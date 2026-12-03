import { FAULT_TYPES, LOCALES, type FaultDto } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { pushPayload, pushText } from './text.ts'

const FSI = '⁨'
const PDI = '⁩'

const fault = (over: Partial<FaultDto> = {}): FaultDto => ({
  id: 12,
  type: 'overheat',
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 64.2,
  limitValue: 50,
  worstValue: 64.2,
  detectedAt: '2026-12-03T10:00:00.000Z',
  openedAt: '2026-12-03T10:00:02.000Z',
  pushSentAt: null,
  clearedAt: null,
  ...over,
})

describe('pushText (AC-7)', () => {
  it('writes the started cause with the trigger and the limit', () => {
    expect(pushText(fault(), 'started', 'en')).toEqual({
      title: 'Junction box is overheating',
      body: `${FSI}64.2 °C${PDI}, limit ${FSI}50.0 °C${PDI}`,
    })
  })

  it('uses causeNoLimit when the limit is null and causeDemo for a demo fault', () => {
    expect(pushText(fault({ limitValue: null }), 'started', 'en').body).toBe(`${FSI}64.2 °C${PDI}`)
    expect(pushText(fault({ demo: true }), 'started', 'en').body).toBe(
      'Started from the demo button',
    )
  })

  it('writes the clear with the duration from opened to cleared', () => {
    const cleared = fault({ clearedAt: '2026-12-03T10:03:42.000Z' })
    expect(pushText(cleared, 'cleared', 'en')).toEqual({
      title: 'Overheating cleared',
      body: `Lasted ${FSI}3 min${PDI}`,
    })
  })

  it('writes Arabic text with isolates around the numbers', () => {
    const text = pushText(fault(), 'started', 'ar')
    expect(text.title).toBe('ارتفاع حرارة صندوق التوصيلات')
    expect(text.body).toContain(`${FSI}64.2 °C${PDI}`)
    expect(text.body).toContain(`${FSI}50.0 °C${PDI}`)
  })

  it('leaves no tag and no placeholder in any push text', () => {
    const variants = [
      fault(),
      fault({ limitValue: null }),
      fault({ demo: true }),
      fault({ clearedAt: '2026-12-03T11:30:00.000Z' }),
    ]
    const texts = LOCALES.flatMap((locale) =>
      FAULT_TYPES.flatMap((type) =>
        variants.flatMap((f) =>
          (['started', 'cleared'] as const).map((kind) => pushText({ ...f, type }, kind, locale)),
        ),
      ),
    )
    const all = texts.flatMap((t) => [t.title, t.body]).join('\n')
    expect(all).not.toContain('<')
    expect(all).not.toContain('{{')
  })
})

describe('pushPayload', () => {
  it('tags by fault type, links to the card and sets lang and dir', () => {
    const payload = pushPayload({ kind: 'started', fault: fault() }, 'ar')
    expect(payload).toMatchObject({ tag: 'overheat', url: '/faults/12', lang: 'ar', dir: 'rtl' })
    expect(pushPayload({ kind: 'started', fault: fault() }, 'en').dir).toBe('ltr')
  })
})
