import ar from '@solar/shared/locales/ar.json'
import en from '@solar/shared/locales/en.json'
import { describe, expect, it } from 'vitest'
import { firstLocale } from './index'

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

describe('firstLocale', () => {
  it.each([
    ['ar', 'ar'],
    ['ar-JO', 'ar'],
    ['AR-sa', 'ar'],
    ['en-US', 'en'],
    ['fr', 'en'],
  ] as const)('%s starts in %s', (device, locale) => {
    expect(firstLocale(device)).toBe(locale)
  })
})
