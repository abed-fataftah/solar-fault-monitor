// The SSE fan out (spec 0001: one instance, clients in memory). This module is
// the one edge that holds the client set and the last board status sent.
import type { BoardStatus, SseEvent } from '@solar/shared'

/** Beyond this many open streams a new one is refused, so the free instance stays up. */
export const LIVE_CLIENT_CAP = 100

export type LiveListener = (event: SseEvent) => void

export type LiveHub = {
  /** Adds a listener; returns the function that removes it, or null at the cap. */
  readonly subscribe: (listener: LiveListener) => (() => void) | null
  readonly publish: (event: SseEvent) => void
  /** Publishes a `board` event only when online, dark, demo or limits changed. */
  readonly publishBoard: (board: BoardStatus) => void
  readonly size: () => number
}

/** Same board for the stream: `lastSeenAt` moves with every reading, so it is left out. */
export const sameBoard = (a: BoardStatus, b: BoardStatus): boolean =>
  a.online === b.online &&
  a.dark === b.dark &&
  a.demo === b.demo &&
  JSON.stringify(a.limits) === JSON.stringify(b.limits)

export const createLiveHub = (): LiveHub => {
  const listeners = new Set<LiveListener>()
  const sent: { board: BoardStatus | null } = { board: null }

  const publish = (event: SseEvent): void => {
    for (const listener of listeners) listener(event)
  }

  return {
    subscribe: (listener) => {
      if (listeners.size >= LIVE_CLIENT_CAP) return null
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    publish,
    publishBoard: (board) => {
      if (sent.board !== null && sameBoard(sent.board, board)) return
      sent.board = board
      publish({ event: 'board', data: board })
    },
    size: () => listeners.size,
  }
}
