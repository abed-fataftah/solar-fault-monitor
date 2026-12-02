import type { ReactNode } from 'react'

/**
 * A number with its unit, or a time, kept left to right inside any sentence
 * (spec 0004, AC-6), so `12.38 V` reads the same in Arabic.
 */
export function Ltr({ children }: { readonly children: ReactNode }) {
  return <bdi dir="ltr">{children}</bdi>
}
