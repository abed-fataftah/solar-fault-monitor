// Turns the `limit + 1` rows a list query fetched into one `FaultPage`
// (spec 0010, AC-1): the extra row only says that older faults exist.
import type { FaultDto, FaultPage } from '@solar/shared'

export const toFaultPage = (rows: readonly FaultDto[], limit: number): FaultPage => {
  const items = rows.slice(0, limit)
  const more = rows.length > limit
  return { items, nextCursor: more ? (items.at(-1)?.id ?? null) : null }
}
