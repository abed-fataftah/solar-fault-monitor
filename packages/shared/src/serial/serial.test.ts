import { describe, expect, it } from 'vitest'
import { ReadingPostSchema } from '../readings/readings'
import { GOLDEN_CONFIG_LINE, GOLDEN_LIMITS, GOLDEN_READINGS } from './fixtures'
import { checksum, parseSerialLine, toReadingPost, type SerialErrorKind } from './serial'

/** Rebuilds a line with a correct checksum, so a test can target one other rule. */
const signed = (body: string): string => `${body}*${checksum(body)}`

const errorKind = (line: string): SerialErrorKind | 'ok' => {
  const result = parseSerialLine(line)
  return result.ok ? 'ok' : result.error.kind
}

const NORMAL = GOLDEN_READINGS[0]!.line
const NORMAL_BODY = NORMAL.slice(0, NORMAL.lastIndexOf('*'))

describe('golden reading lines', () => {
  it.each(GOLDEN_READINGS.map((golden) => [golden.name, golden] as const))(
    '%s parses into a valid body that matches the expected JSON',
    (_name, golden) => {
      const parsed = parseSerialLine(golden.line)
      if (!parsed.ok || parsed.value.kind !== 'reading') {
        throw new Error(`expected a reading line, got ${JSON.stringify(parsed)}`)
      }
      const body = toReadingPost(parsed.value, golden.sessionId, golden.holdMs, golden.limits)
      expect(ReadingPostSchema.safeParse(body).success).toBe(true)
      expect(body).toStrictEqual(golden.expected)
      expect(JSON.parse(JSON.stringify(body))).toStrictEqual(golden.expected)
    },
  )

  it('leaves limits out until a config line has arrived', () => {
    const parsed = parseSerialLine(NORMAL)
    if (!parsed.ok || parsed.value.kind !== 'reading') throw new Error('expected a reading')
    expect('limits' in toReadingPost(parsed.value, '9f3c2a1b', 0)).toBe(false)
  })
})

describe('line endings and length', () => {
  it('strips a trailing \\r and \\r\\n', () => {
    expect(errorKind(`${NORMAL}\r`)).toBe('ok')
    expect(errorKind(`${NORMAL}\r\n`)).toBe('ok')
  })

  it('accepts an empty ages field when the mask is 0', () => {
    expect(NORMAL_BODY.endsWith(',')).toBe(true)
    expect(errorKind(NORMAL)).toBe('ok')
  })

  it('rejects a line over 160 characters', () => {
    const long = signed(`${NORMAL_BODY}${'1'.repeat(160)}`)
    expect(errorKind(long)).toBe('too_long')
  })
})

describe('rejections (typed, never thrown)', () => {
  it('rejects a line with one changed character', () => {
    expect(errorKind(NORMAL.replace('12.41', '12.42'))).toBe('bad_checksum')
  })

  it('rejects a missing or malformed checksum', () => {
    expect(errorKind(NORMAL_BODY)).toBe('malformed')
    expect(errorKind(`${NORMAL_BODY}*6`)).toBe('malformed')
    expect(errorKind(`${NORMAL_BODY}*${checksum(NORMAL_BODY).toLowerCase()}x`)).toBe('malformed')
  })

  it('rejects an unknown type', () => {
    expect(errorKind(signed(NORMAL_BODY.replace(/^R/, 'X')))).toBe('unknown_type')
  })

  it('rejects an unknown version', () => {
    expect(errorKind(signed(NORMAL_BODY.replace(/^R,1,/, 'R,2,')))).toBe('bad_version')
    expect(errorKind(signed('C,2,ot=60'))).toBe('bad_version')
  })

  it('rejects the wrong field count', () => {
    expect(errorKind(signed(`${NORMAL_BODY},`))).toBe('field_count')
    expect(errorKind(signed(NORMAL_BODY.replace(',78,', ',')))).toBe('field_count')
  })

  it.each([
    ['a word for the voltage', NORMAL_BODY.replace('12.41', 'abc')],
    ['an empty raw count', NORMAL_BODY.replace(',512,', ',,')],
    ['a decimal light percent', NORMAL_BODY.replace(',78,', ',78.5,')],
    ['a bad age', `${NORMAL_BODY}12x`],
    ['an empty age between colons', `${NORMAL_BODY}5::6`],
  ])('rejects a non numeric field: %s', (_name, body) => {
    expect(errorKind(signed(body))).toBe('not_numeric')
  })

  it('never throws on garbage input', () => {
    for (const junk of ['', '*', '***', ',,,,*00', '\r\n', 'R*52', 'R,1*1E']) {
      expect(() => parseSerialLine(junk)).not.toThrow()
      expect(parseSerialLine(junk).ok).toBe(false)
    }
  })
})

describe('config line', () => {
  it('parses the golden config line into a limits map', () => {
    expect(parseSerialLine(GOLDEN_CONFIG_LINE)).toEqual({
      ok: true,
      value: { kind: 'config', limits: GOLDEN_LIMITS },
    })
  })

  it('ignores unknown keys without error', () => {
    expect(parseSerialLine(signed('C,1,ot=55,zz=hello,du=40'))).toEqual({
      ok: true,
      value: { kind: 'config', limits: { ot: 55 } },
    })
  })

  it('requires known keys to be numbers', () => {
    expect(errorKind(signed('C,1,ot=hot'))).toBe('not_numeric')
    expect(errorKind(signed('C,1,ot='))).toBe('not_numeric')
  })

  it('rejects a pair with no key', () => {
    expect(errorKind(signed('C,1,=5'))).toBe('malformed')
    expect(errorKind(signed('C,1,ot'))).toBe('malformed')
  })
})
