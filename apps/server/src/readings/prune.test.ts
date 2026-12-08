import { describe, expect, it } from 'vitest'
import { createDb } from '../db/client.ts'
import { log } from '../log.ts'
import { pruneCutoff, pruneReadingsQuery } from './prune.ts'

describe('pruneCutoff', () => {
  it('goes back retention_days whole days', () => {
    const now = new Date('2026-12-31T12:00:00.000Z')
    expect(pruneCutoff(now, 30).toISOString()).toBe('2026-12-01T12:00:00.000Z')
  })
})

describe('pruneReadingsQuery', () => {
  it('deletes only old readings that no fault links to', () => {
    // The pool never connects: building SQL needs no database.
    const { db } = createDb('postgresql://u:p@localhost:1/none', log)
    const { sql, params } = pruneReadingsQuery(db, new Date('2026-12-01T00:00:00.000Z')).toSQL()
    expect(sql).toContain('delete from "readings"')
    expect(sql).toContain('"readings"."received_at" < $1')
    expect(sql).toContain('not exists')
    expect(sql).toContain('"faults"."open_reading_id" = "readings"."id"')
    expect(sql).toContain('"faults"."clear_reading_id" = "readings"."id"')
    expect(params).toEqual(['2026-12-01T00:00:00.000Z'])
  })
})
