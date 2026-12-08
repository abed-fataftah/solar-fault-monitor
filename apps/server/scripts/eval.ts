// The evaluation runner (spec 0012, AC-12): a guided laptop script for one
// person running about 70 trials. Every mark is one Enter press; the server
// stamps the moment on its own clock.
//
//   corepack pnpm eval
//
// Reads EVAL_URL and EVAL_KEY from apps/server/.env. Resumes an open session,
// offers to abort a run a crash left open, then shows the menu.
import { stdin as input, stdout as output } from 'node:process'
import { createInterface, type Interface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'
import {
  API_ROUTES,
  DEMO_ORDER,
  EvalReportDtoSchema,
  EvalSessionDtoSchema,
  EvalStateDtoSchema,
  FAULT_TYPES,
  LiveSnapshotSchema,
  QUIET_SCENARIOS,
  ScoredRunDtoSchema,
  nextDemoStep,
  sameLimits,
  typeOrder,
  type EvalSessionDto,
  type FaultType,
  type ProgressRow,
  type QuietScenario,
  type ScoredRunDto,
} from '@solar/shared'
import { z } from 'zod'
import {
  createEvalClient,
  expectOk,
  readEvalEnv,
  type Answer,
  type EvalClient,
} from './eval-client.ts'

// ---------------------------------------------------------------- constants

const POLL_MS = 1000
const HEALTH_POLL_MS = 5000
const READY_POLL_MS = 2000
/** Demo presses at least this far apart: the 10 s demo minimum plus one reading and margin. */
export const DEMO_PRESS_SPACING_MS = 12_000

/** Per type defaults, editable at the prompt (spec 0012, Value sourcing). */
export const METHOD_DEFAULTS: Readonly<Record<FaultType, string>> = {
  overheat: 'hair dryer on the LM35',
  shading: 'sheet over the panel',
  panel_cut: 'panel lead unplugged',
  // Update after the spec 0008 desk calibration settles how you cause it.
  low_output: 'cells partly covered',
  offline: 'ESP32 unplugged',
}
export const DEMO_METHOD = 'demo button'

/** Quiet run lengths in ms; null runs until you press Enter (dusk). */
export const QUIET_MS: Readonly<Record<QuietScenario, number | null>> = {
  room_light: 30 * 60_000,
  sun: 30 * 60_000,
  full_cover: 5 * 60_000,
  hand_wave: 5 * 60_000,
  dusk: null,
}

const STIMULUS_HINT: Readonly<Record<FaultType, string>> = {
  overheat: 'Heat the LM35 until the fault opens.',
  shading: 'Cover the light sensor or panel.',
  panel_cut: 'Unplug the panel lead.',
  low_output: 'Partly cover the cells.',
  offline: 'Unplug the ESP32 (the fault opens after the offline window).',
}

// ---------------------------------------------------------------- pure helpers

/** The type furthest from its target (ties by type order), or null when all are met. */
export const suggestType = (progress: readonly ProgressRow[], demo: boolean): FaultType | null => {
  const open = progress
    .filter((p) => p.demo === demo && p.done < p.target)
    .toSorted(
      (a, b) => b.target - b.done - (a.target - a.done) || typeOrder(a.type) - typeOrder(b.type),
    )
  return open[0]?.type ?? null
}

/** A 409 reason in plain words (AC-12). */
export const conflictText = (reason: string, faultIds?: readonly number[]): string => {
  switch (reason) {
    case 'fault_open':
      return `A fault is still open (${(faultIds ?? []).map((id) => `#${id}`).join(', ')}). Remove the stimulus and wait for it to clear.`
    case 'demo_on':
      return 'Demo mode is on. Hold the demo button 2 s to end it, then wait for the next reading.'
    case 'dark':
      return 'The board reads dark (night). Demo shading is skipped at night, so demo trials wait for light.'
    case 'limits_changed':
      return 'The board limits changed since this session started. End this session and start a new one.'
    case 'run_open':
      return 'A run is already open. Finish or abort it first.'
    case 'no_session':
      return 'No session is open.'
    case 'chain_broken':
      return 'The demo chain broke (the last step was not detected). Hold the demo button 2 s, wait for the clear, then start a fresh cycle.'
    case 'session_open':
      return 'A session is already open.'
    case 'run_not_open':
      return 'That run is already ended.'
    default:
      return `Refused: ${reason}.`
  }
}

const sec = (ms: number | null): string => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`)

/** The one line printed when a run ends. */
export const outcomeLine = (scored: ScoredRunDto): string => {
  const { run } = scored
  const what =
    run.kind === 'quiet'
      ? `quiet ${run.quietScenario ?? ''}`
      : `${run.expectedType ?? ''} ${run.demo === true ? 'demo' : 'real'}`
  const parts = [`run ${run.id} ${what}: ${scored.outcome}${scored.early ? ' (early)' : ''}`]
  if (scored.misclassifiedAs !== null) parts.push(`as ${scored.misclassifiedAs.type}`)
  if (run.kind === 'quiet') parts.push(`${scored.falseAlarms.length} false alarm(s)`)
  const phones = scored.phones
    .map((p) => `${p.platform} ${sec(p.alertMs)}${p.started.retried ? ' (retried)' : ''}`)
    .join(', ')
  if (phones !== '') parts.push(`alert ${phones}`)
  if (scored.clearing !== null)
    parts.push(
      `${scored.clearing.replaceAll('_', ' ')}${scored.clearMs === null ? '' : ` in ${sec(scored.clearMs)}`}`,
    )
  if (scored.handoverMs !== null) parts.push(`handover ${sec(scored.handoverMs)}`)
  if (scored.extraFaults.length > 0) parts.push(`${scored.extraFaults.length} extra fault(s)`)
  return parts.join(' · ')
}

const includesId = (ids: readonly number[], id: number): boolean => ids.includes(id)

/** What changed between two polls of the same run, as lines to print. */
export const changeLines = (
  before: ScoredRunDto | null,
  after: ScoredRunDto,
): readonly string[] => {
  const faultsBefore = [
    ...(before?.candidates ?? []),
    ...(before?.falseAlarms ?? []),
    ...(before?.extraFaults ?? []),
  ].map((f) => f.id)
  const faultsAfter = [
    ...after.candidates,
    ...after.falseAlarms,
    ...after.extraFaults,
    ...(after.match === null ? [] : [after.match]),
  ]
  const opened = [...new Map(faultsAfter.map((f) => [f.id, f])).values()]
    .filter((f) => !includesId(faultsBefore, f.id) && f.id !== before?.match?.id)
    .map((f) => `  fault #${f.id} ${f.type}${f.demo ? ' (demo)' : ''} opened`)
  const sendsBefore = (before?.sends ?? []).map((s) => s.id)
  const sends = after.sends
    .filter((s) => !includesId(sendsBefore, s.id))
    .map(
      (s) =>
        `  push ${s.event} → ${s.platform} #${s.subscriptionId ?? '?'}: ${s.accepted ? 'accepted' : `failed (${s.statusCode ?? 'network'})`}${s.attempt === 2 ? ', retry' : ''}`,
    )
  const receiptsBefore = (before?.receipts ?? []).map((r) => r.id)
  const receipts = after.receipts
    .filter((r) => !includesId(receiptsBefore, r.id))
    .map((r) => `  phone ${r.platform} #${r.subscriptionId ?? '?'} showed ${r.event}`)
  const cleared =
    after.match !== null &&
    after.match.clearedAt !== null &&
    (before?.match?.clearedAt ?? null) === null
      ? [`  fault #${after.match.id} ${after.match.type} cleared`]
      : []
  return [...opened, ...sends, ...receipts, ...cleared]
}

/** The type picked from a menu answer: a number, a type name, or empty for the suggestion. */
export const pickType = (
  answer: string,
  types: readonly FaultType[],
  suggested: FaultType | null,
): FaultType | null => {
  const text = answer.trim()
  if (text === '') return suggested
  const index = Number(text)
  if (Number.isInteger(index) && index >= 1 && index <= types.length)
    return types[index - 1] ?? null
  return types.find((t) => t === text) ?? null
}

// ---------------------------------------------------------------- edge

const ConflictSchema = z.object({
  error: z.literal('conflict'),
  reason: z.string(),
  faultIds: z.array(z.number()).optional(),
})
const HealthSchema = z.object({ bootedAt: z.string() })
const SessionListSchema = z.array(EvalSessionDtoSchema)

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const conflictOf = (answer: Answer): z.infer<typeof ConflictSchema> | null => {
  if (answer.status !== 409) return null
  const parsed = ConflictSchema.safeParse(answer.body)
  return parsed.success ? parsed.data : null
}

type Ctx = {
  readonly client: EvalClient
  readonly rl: Interface
  readonly session: { current: EvalSessionDto }
  /** The run Ctrl+C aborts. */
  readonly openRunId: { current: number | null }
  readonly bootedAt: { current: string; changed: boolean }
}

const ask = (ctx: Ctx, prompt: string, signal?: AbortSignal): Promise<string> =>
  signal === undefined ? ctx.rl.question(prompt) : ctx.rl.question(prompt, { signal })

const confirm = async (ctx: Ctx, prompt: string, yes = true): Promise<boolean> => {
  const answer = (await ask(ctx, `${prompt} ${yes ? '[Y/n]' : '[y/N]'} `)).trim().toLowerCase()
  return answer === '' ? yes : answer.startsWith('y')
}

const getRun = async (ctx: Ctx, id: number): Promise<ScoredRunDto> =>
  expectOk(await ctx.client.call('GET', API_ROUTES.evalRun(id)), ScoredRunDtoSchema, 'run')

const progressRows = async (ctx: Ctx): Promise<readonly ProgressRow[]> => {
  const sessions = expectOk(
    await ctx.client.call('GET', API_ROUTES.evalSessions),
    SessionListSchema,
    'sessions',
  )
  const ids = sessions.filter((s) => !s.excluded).map((s) => s.id)
  if (ids.length === 0) return []
  const query = ids.map((id) => `session=${id}`).join('&')
  const report = expectOk(
    await ctx.client.call('GET', `${API_ROUTES.evalReport}?${query}`),
    EvalReportDtoSchema,
    'report',
  )
  return report.progress
}

/** Watches /api/health; flags a server restart (boot time change) once. */
const watchBoot = (ctx: Ctx): (() => void) => {
  const timer = setInterval(() => {
    ctx.client
      .call('GET', API_ROUTES.health)
      .then((answer) => {
        const parsed = HealthSchema.safeParse(answer.body)
        if (!parsed.success || parsed.data.bootedAt === ctx.bootedAt.current) return
        ctx.bootedAt.current = parsed.data.bootedAt
        ctx.bootedAt.changed = true
        console.log('\n  WARNING: the server restarted during this run (its boot time changed).')
      })
      .catch(() => undefined)
  }, HEALTH_POLL_MS)
  return () => clearInterval(timer)
}

/** Polls the run every second, printing changes, until `done` says stop (or the signal aborts). */
const follow = async (
  ctx: Ctx,
  id: number,
  last: { current: ScoredRunDto | null },
  done: (run: ScoredRunDto) => boolean,
  signal?: AbortSignal,
): Promise<ScoredRunDto> => {
  for (;;) {
    const run = await getRun(ctx, id).catch(() => last.current)
    if (run !== null) {
      for (const line of changeLines(last.current, run)) console.log(line)
      last.current = run
      if (done(run)) return run
    }
    if (signal?.aborted === true && last.current !== null) return last.current
    await sleep(POLL_MS)
  }
}

/** Waits until the board is clean for a start: no open fault, demo off, light for demo, same limits. */
const waitReady = async (ctx: Ctx, demo: boolean): Promise<void> => {
  const said = { last: '' }
  for (;;) {
    const snapshot = LiveSnapshotSchema.parse(
      (await ctx.client.call('GET', API_ROUTES.latest)).body,
    )
    const reason =
      snapshot.openFaults.length > 0
        ? conflictText(
            'fault_open',
            snapshot.openFaults.map((f) => f.id),
          )
        : snapshot.board.demo
          ? conflictText('demo_on')
          : demo && snapshot.board.dark
            ? conflictText('dark')
            : !sameLimits(snapshot.board.limits, ctx.session.current.limits)
              ? conflictText('limits_changed')
              : null
    if (reason === null) return
    if (reason !== said.last) console.log(`  waiting: ${reason}`)
    said.last = reason
    await sleep(READY_POLL_MS)
  }
}

/** Starts a run; a 409 is shown in plain words and returns null. */
const startRun = async (ctx: Ctx, body: unknown): Promise<ScoredRunDto | null> => {
  const answer = await ctx.client.call('POST', API_ROUTES.evalRuns, body)
  const refused = conflictOf(answer)
  if (refused !== null) {
    console.log(`  ${conflictText(refused.reason, refused.faultIds)}`)
    return null
  }
  const run = expectOk(answer, ScoredRunDtoSchema, 'start run')
  ctx.openRunId.current = run.run.id
  return run
}

const endRun = async (ctx: Ctx, id: number, aborted = false): Promise<ScoredRunDto> => {
  const ended = expectOk(
    await ctx.client.call('POST', API_ROUTES.evalRunEnd(id), { aborted }),
    ScoredRunDtoSchema,
    'end run',
  )
  ctx.openRunId.current = null
  return ended
}

const offerInvalidate = async (ctx: Ctx, id: number): Promise<void> => {
  if (!ctx.bootedAt.changed) return
  ctx.bootedAt.changed = false
  if (await confirm(ctx, `The server restarted during run ${id}. Mark it invalid?`)) {
    await ctx.client.call('POST', API_ROUTES.evalRunInvalidate(id), {
      reason: 'server restarted during the run',
    })
    console.log(`  run ${id} marked invalid`)
  }
}

/** Restore, wait for the clear window, end, print the outcome. */
const finishTrial = async (
  ctx: Ctx,
  run: ScoredRunDto,
  last: { current: ScoredRunDto | null },
): Promise<ScoredRunDto> => {
  const id = run.run.id
  expectOk(
    await ctx.client.call('POST', API_ROUTES.evalRunRestore(id)),
    ScoredRunDtoSchema,
    'restore',
  )
  const restoredAt = Date.now()
  const clearMs = (run.run.clearWindowS ?? 60) * 1000
  console.log(
    `  restored. Waiting up to ${clearMs / 1000} s for the clear (Enter to stop waiting)...`,
  )
  const stop = new AbortController()
  const skip = ask(ctx, '', stop.signal)
    .then(() => stop.abort())
    .catch(() => undefined)
  await follow(
    ctx,
    id,
    last,
    (r) => (r.match !== null && r.match.clearedAt !== null) || Date.now() - restoredAt > clearMs,
    stop.signal,
  )
  stop.abort()
  await skip
  const ended = await endRun(ctx, id)
  console.log(outcomeLine(ended))
  await offerInvalidate(ctx, id)
  return ended
}

const realTrial = async (ctx: Ctx): Promise<void> => {
  const progress = await progressRows(ctx)
  const suggested = suggestType(progress, false)
  const types = [...FAULT_TYPES]
  console.log('\nReal trial. Pick the fault you will cause:')
  types.forEach((type, i) => {
    const row = progress.find((p) => p.type === type && !p.demo)
    console.log(
      `  ${i + 1}. ${type.padEnd(11)} ${row?.done ?? 0}/${row?.target ?? 10}${type === suggested ? '  ← suggested' : ''}`,
    )
  })
  const type = pickType(await ask(ctx, `Type [${suggested ?? 'none'}]: `), types, suggested)
  if (type === null) return void console.log('  no type picked')
  const methodAnswer = await ask(ctx, `Method [${METHOD_DEFAULTS[type]}]: `)
  const method = methodAnswer.trim() === '' ? METHOD_DEFAULTS[type] : methodAnswer.trim()
  const note = (await ask(ctx, 'Note (optional): ')).trim()

  await waitReady(ctx, false)
  await ask(ctx, `Press Enter, then apply the stimulus. (${STIMULUS_HINT[type]}) `)
  const run = await startRun(ctx, {
    kind: 'trial',
    expectedType: type,
    demo: false,
    method,
    ...(note === '' ? {} : { note }),
  })
  if (run === null) return
  const id = run.run.id
  const windowMs = (run.run.windowS ?? 60) * 1000
  const startedAt = Date.now()
  console.log(`  run ${id} started. Watching for up to ${windowMs / 1000} s...`)
  const last = { current: run as ScoredRunDto | null }
  const seen = await follow(
    ctx,
    id,
    last,
    (r) => r.match !== null || Date.now() - startedAt > windowMs,
  )
  console.log(
    seen.match === null ? '  window passed with no match.' : `  detected: fault #${seen.match.id}.`,
  )
  await ask(ctx, 'Remove the stimulus, then press Enter. ')
  await finishTrial(ctx, seen, last)
}

/** Waits out the press spacing, refusing an early Enter. */
const pressSpacing = async (ctx: Ctx, since: number, prompt: string): Promise<void> => {
  for (;;) {
    const left = DEMO_PRESS_SPACING_MS - (Date.now() - since)
    if (left <= 0) break
    process.stdout.write(`\r  next press in ${Math.ceil(left / 1000)} s   `)
    await sleep(Math.min(1000, left))
  }
  process.stdout.write('\r                          \r')
  for (;;) {
    await ask(ctx, prompt)
    if (Date.now() - since >= DEMO_PRESS_SPACING_MS) return
    console.log(
      `  too soon: wait ${Math.ceil((DEMO_PRESS_SPACING_MS - (Date.now() - since)) / 1000)} s more.`,
    )
  }
}

const demoCycle = async (ctx: Ctx): Promise<void> => {
  console.log('\nDemo cycle: overheat, shading, low output, panel cut, then a long press.')
  await waitReady(ctx, true)
  await ask(ctx, 'Press Enter, then press the demo button once (demo starts at overheat). ')
  const first = await startRun(ctx, {
    kind: 'trial',
    expectedType: DEMO_ORDER[0],
    demo: true,
    method: DEMO_METHOD,
  })
  if (first === null) return
  const runIds: number[] = []
  const state = { run: first, mark: Date.now(), last: { current: first as ScoredRunDto | null } }

  for (;;) {
    const windowMs = (state.run.run.windowS ?? 60) * 1000
    const seen = await follow(
      ctx,
      state.run.run.id,
      state.last,
      (r) => r.match !== null || Date.now() - state.mark > windowMs,
    )
    const next =
      state.run.run.expectedType === null ? null : nextDemoStep(state.run.run.expectedType)
    if (seen.match === null || next === null) {
      if (seen.match === null) console.log(`  ${conflictText('chain_broken')}`)
      await pressSpacing(
        ctx,
        state.mark,
        'Press Enter, then hold the demo button 2 s (long press) to end demo mode. ',
      )
      const ended = await finishTrial(ctx, seen, state.last)
      runIds.push(ended.run.id)
      break
    }
    await pressSpacing(ctx, state.mark, `Press Enter, then press the demo button once (${next}). `)
    const chained = await startRun(ctx, {
      kind: 'trial',
      expectedType: next,
      demo: true,
      method: DEMO_METHOD,
      chainFrom: state.run.run.id,
    })
    if (chained === null) {
      await ask(ctx, 'Hold the demo button 2 s to end demo mode, then press Enter. ')
      runIds.push((await finishTrial(ctx, seen, state.last)).run.id)
      break
    }
    runIds.push(state.run.run.id)
    state.run = chained
    state.mark = Date.now()
    state.last = { current: chained }
  }
  console.log('\nDemo cycle results:')
  // Read again: each handover is only known after the next reading cleared the step.
  for (const id of runIds) console.log(`  ${outcomeLine(await getRun(ctx, id))}`)
}

const quietRun = async (ctx: Ctx): Promise<void> => {
  console.log('\nQuiet run: cause nothing; every fault that opens is a false alarm.')
  QUIET_SCENARIOS.forEach((s, i) => {
    const ms = QUIET_MS[s]
    console.log(
      `  ${i + 1}. ${s.padEnd(11)} ${ms === null ? 'until you press Enter' : `${ms / 60_000} min`}`,
    )
  })
  const index = Number((await ask(ctx, 'Scenario: ')).trim())
  const scenario = QUIET_SCENARIOS[index - 1]
  if (scenario === undefined) return void console.log('  no scenario picked')
  const note = (await ask(ctx, 'Note (optional): ')).trim()
  await waitReady(ctx, false)
  await ask(ctx, 'Press Enter to start the quiet run. ')
  const run = await startRun(ctx, {
    kind: 'quiet',
    quietScenario: scenario,
    ...(note === '' ? {} : { note }),
  })
  if (run === null) return
  const id = run.run.id
  const lengthMs = QUIET_MS[scenario]
  const startedAt = Date.now()
  console.log(
    lengthMs === null
      ? '  running. Press Enter to end.'
      : `  running for ${lengthMs / 60_000} min. Press Enter to end early.`,
  )
  const stop = new AbortController()
  const early = ask(ctx, '', stop.signal)
    .then(() => stop.abort())
    .catch(() => undefined)
  const tick = setInterval(() => {
    if (lengthMs === null) return
    const left = lengthMs - (Date.now() - startedAt)
    if (left > 0) process.stdout.write(`\r  ${Math.ceil(left / 60_000)} min left   `)
  }, 30_000)
  const last = { current: run as ScoredRunDto | null }
  await follow(
    ctx,
    id,
    last,
    () => lengthMs !== null && Date.now() - startedAt >= lengthMs,
    stop.signal,
  )
  clearInterval(tick)
  stop.abort()
  await early
  const ended = await endRun(ctx, id)
  console.log(`\n${outcomeLine(ended)}`)
  await offerInvalidate(ctx, id)
}

const invalidate = async (ctx: Ctx): Promise<void> => {
  const report = expectOk(
    await ctx.client.call('GET', `${API_ROUTES.evalReport}?session=${ctx.session.current.id}`),
    EvalReportDtoSchema,
    'report',
  )
  const recent = report.runs.slice(-10)
  if (recent.length === 0) return void console.log('  no ended runs in this session')
  for (const r of recent) console.log(`  ${outcomeLine(r)}`)
  const id = Number((await ask(ctx, 'Run id to invalidate (or to make valid again): ')).trim())
  const target = recent.find((r) => r.run.id === id)
  if (target === undefined) return void console.log('  not one of these runs')
  const body = target.run.invalid
    ? (await confirm(ctx, 'It is invalid. Make it valid again?'))
      ? { valid: true }
      : null
    : { reason: (await ask(ctx, 'Reason: ')).trim() }
  if (body === null || ('reason' in body && body.reason === ''))
    return void console.log('  nothing changed')
  const answer = await ctx.client.call('POST', API_ROUTES.evalRunInvalidate(id), body)
  console.log(
    answer.status === 200
      ? `  ${outcomeLine(ScoredRunDtoSchema.parse(answer.body))}`
      : `  refused (${answer.status})`,
  )
}

const endSession = async (ctx: Ctx): Promise<boolean> => {
  const { id } = ctx.session.current
  const answer = await ctx.client.call('POST', API_ROUTES.evalSessionEnd(id))
  const refused = conflictOf(answer)
  if (refused !== null) {
    console.log(`  ${conflictText(refused.reason)}`)
    return false
  }
  expectOk(answer, EvalSessionDtoSchema, 'end session')
  const reason = (
    await ask(
      ctx,
      'Exclude this session from the results? Type a reason, or press Enter to keep it: ',
    )
  ).trim()
  if (reason !== '') {
    await ctx.client.call('POST', API_ROUTES.evalSessionExclude(id), { excluded: true, reason })
    console.log(`  session ${id} ended and excluded`)
  } else {
    console.log(`  session ${id} ended`)
  }
  return true
}

const menu = async (ctx: Ctx): Promise<void> => {
  for (;;) {
    console.log(`\nSession ${ctx.session.current.id} "${ctx.session.current.label}"`)
    console.log(
      '  1. trial (real)\n  2. demo cycle\n  3. quiet run\n  4. invalidate a run\n  5. end session\n  q. quit (the session stays open)',
    )
    const choice = (await ask(ctx, '> ')).trim().toLowerCase()
    try {
      if (choice === '1') await realTrial(ctx)
      else if (choice === '2') await demoCycle(ctx)
      else if (choice === '3') await quietRun(ctx)
      else if (choice === '4') await invalidate(ctx)
      else if (choice === '5') {
        if (await endSession(ctx)) return
      } else if (choice === 'q') return
    } catch (error) {
      console.error(`  error: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

const quit = (rl: Interface): never => {
  rl.close()
  process.exit(130)
}

const main = async (): Promise<void> => {
  const client = createEvalClient(readEvalEnv(process.env))
  const rl = createInterface({ input, output })
  console.log(`eval: ${client.url} (waking the server can take a minute)`)
  const health = HealthSchema.parse((await client.call('GET', API_ROUTES.health)).body)
  const state = expectOk(
    await client.call('GET', API_ROUTES.evalState),
    EvalStateDtoSchema,
    'state',
  )

  const session =
    state.session ??
    (await (async () => {
      const label =
        (await rl.question('New session label (for example "desk, cloudy morning"): ')).trim() ||
        'session'
      const note = (await rl.question('Note (optional): ')).trim()
      return expectOk(
        await client.call('POST', API_ROUTES.evalSessions, {
          label,
          ...(note === '' ? {} : { note }),
        }),
        EvalSessionDtoSchema,
        'open session',
      )
    })())
  if (state.session !== null) console.log(`Resuming session ${session.id} "${session.label}".`)

  const ctx: Ctx = {
    client,
    rl,
    session: { current: session },
    openRunId: { current: null },
    bootedAt: { current: health.bootedAt, changed: false },
  }

  // Ctrl+C ends the open run as aborted, then quits.
  rl.on('SIGINT', () => {
    const id = ctx.openRunId.current
    console.log('\n  stopping...')
    if (id === null) return quit(rl)
    endRun(ctx, id, true)
      .then((r) => console.log(`  ${outcomeLine(r)}`))
      .catch(() => undefined)
      .finally(() => quit(rl))
  })

  if (state.openRun !== null) {
    const id = state.openRun.run.id
    if (await confirm(ctx, `Run ${id} was left open (a crash?). Abort it?`)) {
      console.log(`  ${outcomeLine(await endRun(ctx, id, true))}`)
    } else {
      ctx.openRunId.current = id
      console.log('  left open; finish it here before starting another.')
      if (state.openRun.run.kind === 'quiet') {
        await ask(ctx, 'Press Enter to end the quiet run. ')
        console.log(`  ${outcomeLine(await endRun(ctx, id))}`)
      } else {
        const last = { current: state.openRun as ScoredRunDto | null }
        if (state.openRun.run.restoredAt === null) {
          await ask(ctx, 'Remove the stimulus, then press Enter. ')
          await finishTrial(ctx, state.openRun, last)
        } else {
          console.log(`  ${outcomeLine(await endRun(ctx, id))}`)
        }
      }
    }
  }

  const stopBoot = watchBoot(ctx)
  try {
    await menu(ctx)
  } finally {
    stopBoot()
    rl.close()
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  })
}
