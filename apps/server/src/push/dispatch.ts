// Sends a push for each transition to every stored subscription (spec 0005,
// AC-7). Runs after the commit and never throws to the route. 404 or 410
// deletes the subscription; any other failure is retried once after 5 s for
// the subscribers that failed, then logged.
import type { Log } from '../log.ts'
import type { Store } from '../readings/store.ts'
import { pushPayload } from './text.ts'
import type { PushEvent, PushSender, SendOutcome, Subscription } from './types.ts'

export const PUSH_RETRY_DELAY_MS = 5000

export type PushStore = Pick<
  Store,
  'listSubscriptions' | 'deleteSubscription' | 'markPushSent' | 'isFaultCleared'
>

export type PushDispatcher = {
  /** Resolves once the first round is sent; a retry runs later on its own timer. */
  readonly dispatch: (events: readonly PushEvent[]) => Promise<void>
}

export type DispatcherDeps = {
  readonly store: PushStore
  readonly send: PushSender
  readonly now: () => Date
  readonly log: Log
  /** The timer edge, injected so tests run the retry by hand. */
  readonly schedule?: (run: () => void, ms: number) => void
}

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const createPushDispatcher = (deps: DispatcherDeps): PushDispatcher => {
  const { store, send, now, log } = deps
  const schedule = deps.schedule ?? ((run, ms) => void setTimeout(run, ms))

  /** `push_sent_at` once, on the first accepted "started" send of this fault. */
  const markOnce = (event: PushEvent): (() => Promise<void>) => {
    const done = { marked: event.kind !== 'started' }
    return async () => {
      if (done.marked) return
      done.marked = true
      await store.markPushSent(event.fault.id, now())
    }
  }

  /** Sends to each subscriber; returns the ones that failed and should be retried. */
  const sendRound = async (
    event: PushEvent,
    subscribers: readonly Subscription[],
    markSent: () => Promise<void>,
  ): Promise<readonly Subscription[]> => {
    const outcomes = await Promise.allSettled(
      subscribers.map(async (sub): Promise<SendOutcome> => {
        const outcome = await send(sub, JSON.stringify(pushPayload(event, sub.locale)))
        if (outcome === 'accepted') await markSent()
        if (outcome === 'gone') await store.deleteSubscription(sub.endpoint)
        return outcome
      }),
    )
    return subscribers.filter((_, i) => {
      const result = outcomes[i]
      return result === undefined || result.status === 'rejected' || result.value === 'failed'
    })
  }

  const retry = async (
    event: PushEvent,
    failed: readonly Subscription[],
    markSent: () => Promise<void>,
  ): Promise<void> => {
    if (event.kind === 'started' && (await store.isFaultCleared(event.fault.id))) {
      log.info('push retry skipped, fault already cleared', { faultId: event.fault.id })
      return
    }
    const stillFailed = await sendRound(event, failed, markSent)
    if (stillFailed.length > 0) {
      log.warn('push failed after retry', {
        faultId: event.fault.id,
        kind: event.kind,
        failed: stillFailed.length,
      })
    }
  }

  const dispatchOne = async (
    event: PushEvent,
    subscribers: readonly Subscription[],
  ): Promise<void> => {
    const markSent = markOnce(event)
    const failed = await sendRound(event, subscribers, markSent)
    log.info('push sent', {
      faultId: event.fault.id,
      kind: event.kind,
      subscribers: subscribers.length,
      failed: failed.length,
    })
    if (failed.length === 0) return
    schedule(() => {
      retry(event, failed, markSent).catch((error: unknown) =>
        log.error('push retry error', { faultId: event.fault.id, error: errorText(error) }),
      )
    }, PUSH_RETRY_DELAY_MS)
  }

  return {
    dispatch: async (events) => {
      if (events.length === 0) return
      try {
        const subscribers = await store.listSubscriptions()
        await Promise.all(events.map((event) => dispatchOne(event, subscribers)))
      } catch (error) {
        log.error('push dispatch error', { error: errorText(error) })
      }
    },
  }
}
