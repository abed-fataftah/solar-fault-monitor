/**
 * `<Trans>` components: the locale files wrap each number and time in `<bdi>`,
 * which renders left to right inside any sentence (spec 0004, AC-6).
 */
export const bidiComponents = { bdi: <bdi dir="ltr" /> } as const
