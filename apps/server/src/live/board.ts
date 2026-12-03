// `BoardStatus` from stored values (spec 0002: one `online` rule for badge and fault).
import { isOnline, type BoardStatus, type Limits } from '@solar/shared'

export type BoardValues = {
  readonly lastSeenAt: Date | null
  /** The last stored reading's dark flag (spec 0006, assumption 8). */
  readonly dark: boolean
  readonly demo: boolean
  readonly limits: Limits | null
  readonly offlineOpen: boolean
}

export const toBoardStatus = (values: BoardValues): BoardStatus => ({
  online: isOnline(values.lastSeenAt, values.offlineOpen ? ['offline'] : []),
  lastSeenAt: values.lastSeenAt === null ? null : values.lastSeenAt.toISOString(),
  dark: values.dark,
  demo: values.demo,
  limits: values.limits,
})
