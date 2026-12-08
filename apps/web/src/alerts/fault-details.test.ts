import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { initI18n, setLanguage } from '@/i18n'
import { overheatSent } from '@/ui/showcase/samples'
import { FaultDetails } from './fault-details'

// A `<bdi>` never wraps (theme.css), so a date and its time are two runs: the
// line may break at the `·` between them, never inside either one.

const runs = (html: string): readonly string[] =>
  [...html.matchAll(/<bdi[^>]*>(.*?)<\/bdi>/g)].map((m) => m[1] ?? '')

beforeAll(() => {
  vi.stubGlobal('document', { documentElement: { lang: '', dir: '' }, title: '' })
  initI18n('en')
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('FaultDetails', () => {
  it.each(['en', 'ar'] as const)('isolates each date and time on its own in %s', (locale) => {
    setLanguage(locale)
    const html = renderToStaticMarkup(createElement(FaultDetails, { fault: overheatSent }))
    expect(runs(html).filter((run) => run.includes('·'))).toEqual([])
    expect(html).toMatch(/<\/bdi> · <bdi>/)
  })
})
