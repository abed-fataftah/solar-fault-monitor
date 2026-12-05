// The evaluation report (spec 0012, AC-13):
//
//   corepack pnpm eval:report                    closed, non excluded sessions
//   corepack pnpm eval:report --session 3 --session 4
//
// Calls GET /api/eval/report and writes docs/evaluation/results.md, runs.csv
// and receipts.csv. The renderers are pure: the same data always gives byte
// identical files, apart from the "generated at" line.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  API_ROUTES,
  EvalReportDtoSchema,
  type EvalReportDto,
  type FaultDto,
  type Rate,
  type Stats,
} from '@solar/shared'
import { createEvalClient, expectOk, readEvalEnv } from './eval-client.ts'

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../docs/evaluation')

// ---------------------------------------------------------------- formatting

/** Milliseconds as seconds with 1 decimal (AC-13). */
export const sec = (ms: number | null): string =>
  ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`
const pct = (x: number | null): string => (x === null ? '–' : `${(x * 100).toFixed(1)}%`)
const num = (x: number | null, digits = 2): string => (x === null ? '–' : x.toFixed(digits))
const mode = (demo: boolean): string => (demo ? 'demo' : 'real')
const rate = (r: Rate): string =>
  r.rate === null ? '–' : `${pct(r.rate)} (${pct(r.low)} to ${pct(r.high)})`
const statCells = (s: Stats): readonly string[] => [
  String(s.n),
  sec(s.median),
  sec(s.min),
  sec(s.max),
  sec(s.mean),
]
const medianMax = (s: Stats): string => (s.n === 0 ? '–' : `${sec(s.median)} / ${sec(s.max)}`)
const date = (iso: string): string => iso.slice(0, 16).replace('T', ' ')

const table = (head: readonly string[], rows: readonly (readonly string[])[]): string =>
  rows.length === 0
    ? '_None._\n'
    : [
        `| ${head.join(' | ')} |`,
        `|${head.map(() => '---').join('|')}|`,
        ...rows.map((r) => `| ${r.join(' | ')} |`),
      ].join('\n') + '\n'

const faultLine = (f: FaultDto): string =>
  `fault ${f.id} ${f.type}${f.demo ? ' (demo)' : ''} opened ${date(f.openedAt)}`

const STAT_HEAD = ['n', 'median', 'min', 'max', 'mean'] as const

// ---------------------------------------------------------------- results.md

export const renderResults = (report: EvalReportDto, generatedAt: string): string => {
  const parts: string[] = []
  const add = (s: string) => parts.push(s)

  add('# Fault detection evaluation results\n')
  add(
    `_Generated at ${generatedAt} by \`corepack pnpm eval:report\` (spec 0012). Do not edit by hand._\n`,
  )

  add('## Sessions\n')
  add(
    table(
      ['id', 'label', 'date', 'length', 'limits', 'offline after'],
      report.sessions.map((s) => [
        String(s.id),
        s.label,
        date(s.startedAt),
        s.endedAt === null
          ? 'open'
          : `${((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60_000).toFixed(0)} min`,
        s.limits === null ? '–' : `\`${JSON.stringify(s.limits)}\``,
        `${s.offlineAfterS} s`,
      ]),
    ),
  )
  if (report.limitsDiffer) add('\n> **Warning:** the included sessions used different limits.\n')

  add('\n## Detection per fault type\n')
  for (const demo of [false, true]) {
    add(`\n### ${demo ? 'Demo' : 'Real'} trials\n`)
    add(
      table(
        [
          'type',
          'trials',
          'detected (early)',
          'late',
          'wrong mode',
          'misclassified',
          'missed',
          'rate (Wilson 95%)',
        ],
        report.detection
          .filter((r) => r.demo === demo)
          .map((r) => [
            r.type,
            String(r.trials),
            `${r.detected} (${r.early})`,
            String(r.late),
            String(r.wrongMode),
            String(r.misclassified),
            String(r.missed),
            rate(r.rate),
          ]),
      ),
    )
  }

  add('\n## Confusion\n')
  for (const c of report.confusion) {
    add(`\n### ${c.demo ? 'Demo' : 'Real'}: expected (rows) by detected (columns)\n`)
    add(
      table(
        ['expected', ...c.columns],
        c.rows.map((r) => [r.expected, ...r.counts.map(String)]),
      ),
    )
  }

  add('\n## Extra faults and reopened\n')
  add(
    table(
      ['type', 'extra in real trials', 'extra in demo trials', 'reopened'],
      report.extras.map((e) => [
        e.type,
        String(e.extraReal),
        String(e.extraDemo),
        String(e.reopened),
      ]),
    ),
  )

  add('\n## False alarms (quiet runs)\n')
  add(
    table(
      [
        'scenario',
        'runs',
        'hours',
        'false alarms',
        'per hour',
        'upper bound (3 / hours)',
        'offline (apart)',
      ],
      report.quiet.map((q) => [
        q.scenario,
        String(q.runs),
        num(q.hours),
        String(q.count),
        num(q.perHour),
        num(q.upperBound),
        String(q.offline),
      ]),
    ),
  )
  add('\n### Each quiet false alarm\n')
  add(
    table(
      ['run', 'scenario', 'type', 'trigger', 'worst', 'limit'],
      report.quietAlarms.map((a) => [
        String(a.runId),
        a.scenario,
        a.fault.type,
        `${a.fault.triggerValue} ${a.fault.metricUnit}`,
        `${a.fault.worstValue} ${a.fault.metricUnit}`,
        a.fault.limitValue === null ? '–' : `${a.fault.limitValue} ${a.fault.metricUnit}`,
      ]),
    ),
  )

  add('\n## Timing\n')
  add('\n### Alert time (board decision to the phone), per type and platform\n')
  add(
    table(
      ['type', 'mode', 'platform', ...STAT_HEAD],
      report.alertTimes
        .filter((r) => r.platform !== 'other')
        .map((r) => [r.type, mode(r.demo), r.platform, ...statCells(r.alert)]),
    ),
  )
  const others = report.alertTimes.filter((r) => r.platform === 'other')
  if (others.length > 0) {
    add('\n_Platform "other" (listed apart, not in the headline):_\n\n')
    add(
      table(
        ['type', 'mode', ...STAT_HEAD],
        others.map((r) => [r.type, mode(r.demo), ...statCells(r.alert)]),
      ),
    )
  }
  add('\n### Stages (median / max)\n')
  add(
    table(
      [
        'type',
        'mode',
        'stimulus to detection',
        'upload (offline: timer delay)',
        'server to push',
        'delivery',
        'alert',
      ],
      report.stages.map((s) => [
        s.type,
        mode(s.demo),
        s.demo
          ? '–'
          : `${medianMax(s.stimulusToDetection)}${s.type === 'offline' && s.stimulusToDetection.n > 0 ? ' (offline timeout)' : ''}`,
        medianMax(s.upload),
        medianMax(s.serverToPush),
        medianMax(s.delivery),
        medianMax(s.alert),
      ]),
    ),
  )
  add(`\nNegative stage values (clock skew), kept as they are: ${report.negativeValues}\n`)

  add('\n## Clearing\n')
  add('\n### Real trials: restore to clear\n')
  add(
    table(
      ['type', 'cleared', 'cleared before restore', 'not cleared', 'not restored', ...STAT_HEAD],
      report.clearing.map((c) => [
        c.type,
        String(c.cleared),
        String(c.clearedBeforeRestore),
        String(c.notCleared),
        String(c.notRestored),
        ...statCells(c.clearTime),
      ]),
    ),
  )
  add('\n### Demo trials: handover time\n')
  add(
    table(
      ['type', ...STAT_HEAD],
      report.handover.map((h) => [h.type, ...statCells(h.handover)]),
    ),
  )

  add('\n## Delivery per platform\n')
  add(
    table(
      [
        'platform',
        'accepted sends',
        'receipts',
        'coverage',
        'retried',
        'back to normal n',
        'back to normal median',
        'max',
      ],
      report.platforms.map((p) => [
        p.platform,
        String(p.acceptedSends),
        String(p.receipts),
        pct(p.coverage),
        String(p.retried),
        String(p.backToNormal.n),
        sec(p.backToNormal.median),
        sec(p.backToNormal.max),
      ]),
    ),
  )

  add('\n## Plan progress\n')
  add(
    table(
      ['type', 'mode', 'done', 'target'],
      report.progress.map((p) => [p.type, mode(p.demo), String(p.done), String(p.target)]),
    ),
  )

  add('\n## Lists\n')
  add('\n### Excluded sessions\n')
  add(
    table(
      ['id', 'label', 'reason'],
      report.excludedSessions.map((s) => [String(s.id), s.label, s.excludeReason ?? '–']),
    ),
  )
  add('\n### Invalid runs\n')
  add(
    table(
      ['run', 'expected', 'reason'],
      report.invalidRuns.map((r) => [
        String(r.id),
        r.expectedType ?? r.quietScenario ?? '–',
        r.invalidReason ?? '–',
      ]),
    ),
  )
  add('\n### Aborted runs\n')
  add(
    table(
      ['run', 'expected', 'started'],
      report.abortedRuns.map((r) => [
        String(r.id),
        r.expectedType ?? r.quietScenario ?? '–',
        date(r.startedAt),
      ]),
    ),
  )
  add('\n### Faults between runs (counted nowhere)\n')
  add(
    report.betweenRunFaults.length === 0
      ? '_None._\n'
      : report.betweenRunFaults.map((f) => `- ${faultLine(f)}`).join('\n') + '\n',
  )

  // A blank line after every heading and the stamp line, so any Markdown viewer renders the tables.
  return parts.join('').replaceAll(/^(#+ .*|_Generated at .*_)\n(?!\n)/gm, '$1\n\n')
}

// ---------------------------------------------------------------- CSV

const csvCell = (value: string | number | boolean | null): string => {
  if (value === null) return ''
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
const csv = (
  head: readonly string[],
  rows: readonly (readonly (string | number | boolean | null)[])[],
): string => [head.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n'
const ms = (iso: string | null): number | null => (iso === null ? null : Date.parse(iso))

/** One row per run, every scored field, times in ms since the epoch (AC-13). */
export const renderRunsCsv = (report: EvalReportDto): string =>
  csv(
    [
      'run_id',
      'session_id',
      'kind',
      'expected_type',
      'demo',
      'method',
      'chain_from',
      'quiet_scenario',
      'window_s',
      'clear_window_s',
      'started_at_ms',
      'restored_at_ms',
      'ended_at_ms',
      'aborted',
      'invalid',
      'invalid_reason',
      'outcome',
      'early',
      'match_fault_id',
      'match_type',
      'misclassified_fault_id',
      'misclassified_type',
      'candidates',
      'extra_faults',
      'reopened',
      'false_alarms',
      'clearing',
      'clear_ms',
      'handover_ms',
      'stimulus_to_detection_ms',
      'upload_ms',
      'phones',
    ],
    report.runs.map((r) => [
      r.run.id,
      r.run.sessionId,
      r.run.kind,
      r.run.expectedType,
      r.run.demo,
      r.run.method,
      r.run.chainFrom,
      r.run.quietScenario,
      r.run.windowS,
      r.run.clearWindowS,
      ms(r.run.startedAt),
      ms(r.run.restoredAt),
      ms(r.run.endedAt),
      r.run.aborted,
      r.run.invalid,
      r.run.invalidReason,
      r.outcome,
      r.early,
      r.match?.id ?? null,
      r.match?.type ?? null,
      r.misclassifiedAs?.id ?? null,
      r.misclassifiedAs?.type ?? null,
      r.candidates.map((f) => f.id).join(' '),
      r.extraFaults.map((f) => f.id).join(' '),
      r.reopened.map((f) => f.id).join(' '),
      r.falseAlarms.map((f) => f.id).join(' '),
      r.clearing,
      r.clearMs,
      r.handoverMs,
      r.stimulusToDetectionMs,
      r.uploadMs,
      r.phones.length,
    ]),
  )

/** One row per receipt with its send and stages (AC-13). */
export const renderReceiptsCsv = (report: EvalReportDto): string =>
  csv(
    [
      'receipt_id',
      'fault_id',
      'fault_type',
      'fault_demo',
      'run_id',
      'subscription_id',
      'platform',
      'event',
      'received_at_ms',
      'send_id',
      'send_attempt',
      'sent_at_ms',
      'status_code',
      'server_to_push_ms',
      'delivery_ms',
      'alert_ms',
    ],
    report.receipts.map((r) => [
      r.receipt.id,
      r.receipt.faultId,
      r.faultType,
      r.faultDemo,
      r.runId,
      r.receipt.subscriptionId,
      r.receipt.platform,
      r.receipt.event,
      ms(r.receipt.receivedAt),
      r.send?.id ?? null,
      r.send?.attempt ?? null,
      ms(r.send?.sentAt ?? null),
      r.send?.statusCode ?? null,
      r.serverToPushMs,
      r.deliveryMs,
      r.alertMs,
    ]),
  )

// ---------------------------------------------------------------- edge

/** `--session <id>` (repeatable) to pick sessions; none means the default. */
export const sessionArgs = (argv: readonly string[]): readonly number[] =>
  argv.flatMap((arg, i) => {
    const value =
      arg === '--session' ? argv[i + 1] : arg.startsWith('--session=') ? arg.slice(10) : undefined
    return value === undefined ? [] : [Number(value)]
  })

const main = async (): Promise<void> => {
  const client = createEvalClient(readEvalEnv(process.env))
  const ids = sessionArgs(process.argv.slice(2))
  const query = ids.length === 0 ? '' : `?${ids.map((id) => `session=${id}`).join('&')}`
  console.log(`eval:report: reading ${client.url}${API_ROUTES.evalReport}${query}`)
  const report = expectOk(
    await client.call('GET', `${API_ROUTES.evalReport}${query}`),
    EvalReportDtoSchema,
    'report',
  )
  await mkdir(OUT_DIR, { recursive: true })
  await Promise.all([
    writeFile(join(OUT_DIR, 'results.md'), renderResults(report, new Date().toISOString())),
    writeFile(join(OUT_DIR, 'runs.csv'), renderRunsCsv(report)),
    writeFile(join(OUT_DIR, 'receipts.csv'), renderReceiptsCsv(report)),
  ])
  console.log(
    `eval:report: ${report.sessions.length} sessions, ${report.runs.length} runs, ${report.receipts.length} receipts → docs/evaluation/`,
  )
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  })
}
