import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { applyShowcaseParams } from '@/ui/showcase/params'
import { chooseLanguage, currentLocale, initI18n } from './index'
import { LOCALE_KEY, readStoredLocale, saveLocale } from './stored-locale'

// Spec 0011, AC-2, AC-3 and AC-5. Tests run in plain Node, so storage, the
// document and the address bar are small stubs.

const memoryStorage = (initial: Readonly<Record<string, string>> = {}) => {
  const items = new Map(Object.entries(initial))
  return {
    getItem: vi.fn<(key: string) => string | null>((key) => items.get(key) ?? null),
    setItem: vi.fn<(key: string, value: string) => void>(
      (key, value) => void items.set(key, value),
    ),
  }
}

const throwing = () => {
  throw new Error('storage blocked')
}

const fakeDocument = () => ({
  documentElement: { lang: '', dir: '' },
  title: '',
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('readStoredLocale', () => {
  it.each(['ar', 'en'] as const)('reads a saved %s', (value) => {
    vi.stubGlobal('localStorage', memoryStorage({ [LOCALE_KEY]: value }))
    expect(readStoredLocale()).toBe(value)
  })

  it.each([['de'], [''], ['AR']])('ignores the invalid value %j', (value) => {
    vi.stubGlobal('localStorage', memoryStorage({ [LOCALE_KEY]: value }))
    expect(readStoredLocale()).toBeNull()
  })

  it('gives null when nothing is saved', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    expect(readStoredLocale()).toBeNull()
  })

  it('gives null when reading throws', () => {
    vi.stubGlobal('localStorage', { getItem: throwing, setItem: throwing })
    expect(readStoredLocale()).toBeNull()
  })
})

describe('saveLocale', () => {
  it('writes solar.lang', () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    saveLocale('ar')
    expect(storage.setItem).toHaveBeenCalledWith('solar.lang', 'ar')
  })

  it('ignores a throwing setItem', () => {
    vi.stubGlobal('localStorage', { getItem: throwing, setItem: throwing })
    expect(() => saveLocale('ar')).not.toThrow()
  })
})

describe('chooseLanguage and the showcase', () => {
  beforeAll(() => {
    vi.stubGlobal('document', fakeDocument())
    initI18n('en')
    vi.unstubAllGlobals()
  })

  it('switches, flips <html lang dir>, sets the title and saves', () => {
    const storage = memoryStorage()
    const doc = fakeDocument()
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('document', doc)

    chooseLanguage('ar')

    expect(currentLocale()).toBe('ar')
    expect(doc.documentElement).toEqual({ lang: 'ar', dir: 'rtl' })
    expect(doc.title).not.toBe('')
    expect(storage.setItem).toHaveBeenCalledWith(LOCALE_KEY, 'ar')

    chooseLanguage('en')

    expect(doc.documentElement).toEqual({ lang: 'en', dir: 'ltr' })
    expect(doc.title).toBe('Solar Fault Monitor')
    expect(storage.setItem).toHaveBeenLastCalledWith(LOCALE_KEY, 'en')
  })

  it('still switches when the save throws', () => {
    vi.stubGlobal('localStorage', { getItem: throwing, setItem: throwing })
    vi.stubGlobal('document', fakeDocument())
    chooseLanguage('ar')
    expect(currentLocale()).toBe('ar')
    chooseLanguage('en')
  })

  it('never saves from the showcase ?lng= parameter', () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('document', fakeDocument())
    vi.stubGlobal('window', { location: { search: '?lng=ar' } })

    applyShowcaseParams()

    expect(currentLocale()).toBe('ar')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})
