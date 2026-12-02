// The Uno's protocol.h must mirror the shared fault table (spec 0002, key invariants).
// Lives in the server workspace because the shared package stays free of Node APIs.
import { readFileSync } from 'node:fs'
import {
  BOARD_FAULT_BITS,
  FLAG_BITS,
  LIMIT_KEYS,
  MAX_LINE_LENGTH,
  PROTOCOL_VERSION,
  faultSpec,
  type BoardFaultType,
} from '@solar/shared'
import { describe, expect, it } from 'vitest'

const header = (board: 'uno' | 'esp32'): string =>
  readFileSync(new URL(`../../../firmware/${board}/include/protocol.h`, import.meta.url), 'utf8')

const constant = (text: string, name: string): string | undefined =>
  new RegExp(`constexpr \\w+ ${name}(?:\\[\\])? = ([^;]+);`).exec(text)?.[1]?.trim()

const BIT_NAMES: Readonly<Record<BoardFaultType, string>> = {
  overheat: 'FAULT_BIT_OVERHEAT',
  low_output: 'FAULT_BIT_LOW_OUTPUT',
  panel_cut: 'FAULT_BIT_PANEL_CUT',
  shading: 'FAULT_BIT_SHADING',
}

describe('firmware protocol headers', () => {
  it.each(['uno', 'esp32'] as const)('%s: version and max line length match', (board) => {
    const text = header(board)
    expect(constant(text, 'PROTOCOL_VERSION')).toBe(String(PROTOCOL_VERSION))
    expect(constant(text, 'MAX_LINE_LENGTH')).toBe(String(MAX_LINE_LENGTH))
  })

  it('uno: fault bits match the shared table', () => {
    const text = header('uno')
    BOARD_FAULT_BITS.forEach((type, bit) => {
      expect(constant(text, BIT_NAMES[type])).toBe(`1u << ${bit}`)
    })
  })

  it('uno: flag bits match', () => {
    const text = header('uno')
    expect(constant(text, 'FLAG_BIT_DARK')).toBe(`1u << ${Math.log2(FLAG_BITS.dark)}`)
    expect(constant(text, 'FLAG_BIT_DEMO')).toBe(`1u << ${Math.log2(FLAG_BITS.demo)}`)
  })

  it('uno: limit keys match each fault and the dark key', () => {
    const text = header('uno')
    const keys = [...text.matchAll(/constexpr char LIMIT_KEY_\w+\[\] = "(\w+)";/g)].map(
      (match) => match[1],
    )
    expect(keys.toSorted()).toEqual(LIMIT_KEYS.toSorted())
    expect(constant(text, 'LIMIT_KEY_OVERHEAT')).toBe(`"${faultSpec('overheat').limit}"`)
    expect(constant(text, 'LIMIT_KEY_LOW_OUTPUT')).toBe(`"${faultSpec('low_output').limit}"`)
    expect(constant(text, 'LIMIT_KEY_PANEL_CUT')).toBe(`"${faultSpec('panel_cut').limit}"`)
    expect(constant(text, 'LIMIT_KEY_SHADING')).toBe(`"${faultSpec('shading').limit}"`)
  })
})
