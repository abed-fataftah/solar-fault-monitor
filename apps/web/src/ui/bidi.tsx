import type { ReactNode } from 'react'

/**
 * A number with its unit, a time or a date, isolated from the sentence around
 * it (spec 0004, AC-6). The direction comes from its first strong letter, so
 * `12.38 V` and `20:49:56` read left to right in Arabic too, while a run with
 * an Arabic unit or month (`3 س 12 د`, `4 ديسمبر 2026`) keeps its Arabic
 * order (spec 0011, AC-11).
 */
export function Isolate({ children }: { readonly children: ReactNode }) {
  return <bdi>{children}</bdi>
}
