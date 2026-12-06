// Sends a push for each transition to every stored subscription (spec 0005,
// AC-7). Runs after the commit and never throws to the route. 404 or 410
// deletes the subscription; any other failure is retried once after 5 s for
// the subscribers that failed, then logged. Every attempt is recorded as one
// `push_sends` row for the evaluation (spec 0012, AC-9).
import type { Log } from '../log.ts'
import type { Store } from '../readings/store.ts'
import { pushPayload } from './text.ts'
import type { PushEvent, PushSender, SendOutcome, SendResult, Subscription } from './types.ts'

export const PUSH_RETRY_DELAY_MS = 5000

export type PushStore = Pick<
  Store,
  'listSubscriptions' | 'deleteSubscription' | 'markPushSent' | 'isFaultCleared' | 'recordPushSend'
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

  /**
   * `push_sent_at` once, on the first accepted "started" send of this fault.
   * Marked done only after the write succeeds, so a failed write is tried
   * again by the next accepted send.
   */
  const markOnce = (event: PushEvent): (() => Promise<void>) => {
    const done = { marked: event.kind !== 'started' }
    return async () => {
      if (done.marked) return
      await store.markPushSent(event.fault.id, now())
      done.marked = true
    }
  }

  /** Bookkeeping after a send; a failure is logged and never changes the send outcome. */
  const guarded = async (what: string, event: PushEvent, write: () => Promise<void>) => {
    try {
      await write()
    } catch (error) {
      log.error(`push ${what} failed`, { faultId: event.fault.id, error: errorText(error) })
    }
  }

  /** The send record; a failure to write it is logged and never stops the push. */
  const record = async (
    event: PushEvent,
    sub: Subscription,
    attempt: 1 | 2,
    result: SendResult,
    sentAt: Date,
  ): Promise<void> => {
    try {
      await store.recordPushSend({
        faultId: event.fault.id,
        subscriptionId: sub.id,
        platform: sub.platform,
        event: event.kind,
        attempt,
        sentAt,
        statusCode: result.statusCode,
        accepted: result.outcome === 'accepted',
      })
    } catch (error) {
      log.error('push send record failed', { faultId: event.fault.id, error: errorText(error) })
    }
  }

  /** Sends to each subscriber; returns the ones that failed and should be retried. */
  const sendRound = async (
    event: PushEvent,
    subscribers: readonly Subscription[],
    markSent: () => Promise<void>,
    attempt: 1 | 2,
  ): Promise<readonly Subscription[]> => {
    const outcomes = await Promise.allSettled(
      subscribers.map(async (sub): Promise<SendOutcome> => {
        const result = await send(sub, JSON.stringify(pushPayload(event, sub.locale)))
        // The moment the push service answered (spec 0012, AC-9).
        const sentAt = now()
        // Before a delete, so the row still points at the subscription.
        await record(event, sub, attempt, result, sentAt)
        if (result.outcome === 'accepted') await guarded('mark sent', event, markSent)
        if (result.outcome === 'gone') {
          await guarded('subscription delete', event, () => store.deleteSubscription(sub.endpoint))
        }
        return result.outcome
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
    const stillFailed = await sendRound(event, failed, markSent, 2)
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
    const failed = await sendRound(event, subscribers, markSent, 1)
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
