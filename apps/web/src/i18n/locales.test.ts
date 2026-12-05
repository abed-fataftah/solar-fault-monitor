import ar from '@solar/shared/locales/ar.json'
import en from '@solar/shared/locales/en.json'
import { describe, expect, it } from 'vitest'
import { startLocale } from './index'

// Spec 0004, AC-8: both locale files hold the same keys.

type Tree = { readonly [key: string]: unknown }

const keys = (tree: Tree, prefix = ''): readonly string[] =>
  Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix === '' ? key : `${prefix}.${key}`
    return typeof value === 'object' && value !== null ? keys(value as Tree, path) : [path]
  })

const { _draft, ...arStrings } = ar

describe('locale files', () => {
  it('have the same key set in English and Arabic', () => {
    expect(keys(arStrings).toSorted()).toEqual(keys(en).toSorted())
  })

  it('marks the Arabic file as a draft until feature 14 reviews it', () => {
    expect(_draft).toBe(true)
  })

  it('has no empty string', () => {
    const empty = [en, arStrings].flatMap((tree) =>
      keys(tree).filter((path) => {
        const value = path.split('.').reduce<unknown>((node, key) => (node as Tree)[key], tree)
        return typeof value !== 'string' || value.trim() === ''
      }),
    )
    expect(empty).toEqual([])
  })
})

describe('startLocale', () => {
  it.each([
    [null, 'ar', 'ar'],
    [null, 'ar-JO', 'ar'],
    [null, 'AR-sa', 'ar'],
    [null, 'en-US', 'en'],
    [null, 'fr', 'en'],
    ['ar', 'en-US', 'ar'],
    ['en', 'ar-JO', 'en'],
  ] as const)('stored %s with device %s starts in %s', (stored, device, locale) => {
    expect(startLocale(stored, device)).toBe(locale)
  })
})
