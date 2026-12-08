import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Spec 0004, AC-4 and AC-6, and the key invariants: a scan over apps/web/src.

const SRC = fileURLToPath(new URL('..', import.meta.url))

const walk = (dir: string): readonly string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })

type Source = { readonly file: string; readonly text: string }

const sources: readonly Source[] = walk(SRC)
  .filter((path) => /\.(tsx?|css)$/.test(path) && !path.endsWith('.test.ts'))
  .map((path) => ({
    file: relative(SRC, path).replaceAll('\\', '/'),
    text: readFileSync(path, 'utf8'),
  }))

const code = sources.filter(({ file }) => /\.tsx?$/.test(file))

/** Every `file: match` hit of `pattern` in `files`. */
const hits = (files: readonly Source[], pattern: RegExp): readonly string[] =>
  files.flatMap(({ file, text }) =>
    [...text.matchAll(pattern)].map((m) => `${file}: ${m[0].trim()}`),
  )

// A class token starts after whitespace, a quote, a backtick or a variant colon.
const START = String.raw`(?<=[\s"'\x60:])-?`

const PHYSICAL = new RegExp(
  `${START}(?:ml|mr|pl|pr|left|right|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|border-l|border-r|scroll-ml|scroll-mr)-[\\w[(.]+|${START}text-(?:left|right)\\b`,
  'g',
)

// Spec 0011, AC-10: the physical classes still able to slip past PHYSICAL.
const PHYSICAL_MORE = new RegExp(
  `${START}(?:float|clear)-(?:left|right)\\b|${START}origin-(?:top-|bottom-)?(?:left|right)\\b|${START}bg-(?:left|right)(?:-top|-bottom)?\\b`,
  'g',
)

const TRANSLATE_X = /translate-x-/
const RTL_TRANSLATE_X = /rtl:[^\s"'`]*translate-x-/

const sample = (text: string): Source => ({ file: 'sample.tsx', text })

/** Files using `translate-x` with no `rtl:` `translate-x` partner. */
const unpairedTranslate = (files: readonly Source[]): readonly string[] =>
  files
    .filter(({ text }) => TRANSLATE_X.test(text) && !RTL_TRANSLATE_X.test(text))
    .map(({ file }) => file)

const SHADOW = new RegExp(`${START}shadow-(?!glow-critical\\b|glow-warning\\b)[\\w[(-]+`, 'g')

const MOTION_FILES = new Set(['ui/theme.css', 'ui/motion.ts'])
const HEX_FILES = new Set(['ui/theme.css', 'ui/tokens.ts'])

describe('source scan', () => {
  it('finds sources to scan', () => {
    expect(code.length).toBeGreaterThan(10)
  })

  it('uses no physical left or right layout class (AC-6)', () => {
    expect(hits(code, PHYSICAL)).toEqual([])
  })

  it('uses no physical float, clear, origin or bg position class (spec 0011, AC-10)', () => {
    expect(hits(code, PHYSICAL_MORE)).toEqual([])
  })

  it('pairs every translate-x with an rtl: translate-x in the same file (spec 0011, AC-10)', () => {
    expect(unpairedTranslate(code)).toEqual([])
  })

  it('catches the spec 0011 patterns it guards against', () => {
    const bad = sample(
      "'float-left clear-right origin-left origin-top-right bg-left bg-right-bottom md:float-right'",
    )
    expect(hits([bad], PHYSICAL_MORE)).toHaveLength(7)
    expect(
      hits([sample("'origin-center bg-center float-start clear-end'")], PHYSICAL_MORE),
    ).toEqual([])
    expect(unpairedTranslate([sample("'translate-x-2'")])).toEqual(['sample.tsx'])
    expect(
      unpairedTranslate([sample("'data-[on]:translate-x-2 rtl:data-[on]:-translate-x-2'")]),
    ).toEqual([])
  })

  it('uses no shadow other than the two glows (AC-3, AC-6)', () => {
    expect(hits(code, SHADOW)).toEqual([])
  })

  it('has no raw duration or easing outside theme.css and motion.ts (AC-4)', () => {
    const files = sources.filter(({ file }) => !MOTION_FILES.has(file))
    expect(
      hits(files, /(?<![\w.])_?\d+(?:\.\d+)?m?s(?![\w-])|(?<=_)\d+(?:\.\d+)?m?s(?![\w-])/g),
    ).toEqual([])
    expect(
      hits(files, /cubic-bezier|\b(?:duration|delay)-\d+|\bease-(?:in|out|linear|in-out)\b/g),
    ).toEqual([])
  })

  it('has no looping animation anywhere (AC-4)', () => {
    expect(hits(sources, /\binfinite\b|\banimate-(?:spin|pulse|ping|bounce)\b/g)).toEqual([])
  })

  it('has no hex colour outside theme.css and tokens.ts', () => {
    const files = sources.filter(({ file }) => !HEX_FILES.has(file))
    expect(hits(files, /#[0-9a-fA-F]{3,8}\b/g)).toEqual([])
  })

  // A number never leaves its unit at a line end (AC-6).
  it('keeps every bdi run on one line', () => {
    const theme = sources.find(({ file }) => file === 'ui/theme.css')?.text ?? ''
    expect(theme).toMatch(/\bbdi\s*\{[^}]*white-space:\s*nowrap/)
  })

  // The inline bar is the laptop header's; four tabs overflow a phone (AC-3, AC-5).
  it('shows an inline tab bar only from 1024 px', () => {
    const inline = hits(code, /<TabBar\b[^>]*placement="inline"[^>]*>/g)
    expect(inline.length).toBeGreaterThan(0)
    expect(inline.filter((tag) => !/className="hidden lg:block"/.test(tag))).toEqual([])
  })
})
