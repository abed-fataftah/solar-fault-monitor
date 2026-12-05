/**
 * `<Trans>` components: the locale files wrap each number and time in `<bdi>`,
 * isolated from the sentence with the direction of its first strong letter,
 * like `Isolate` (spec 0004, AC-6; spec 0011, AC-11).
 */
export const bidiComponents = { bdi: <bdi /> } as const
