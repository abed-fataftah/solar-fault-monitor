// The phone platform from a subscribe request's User-Agent (spec 0012, AC-9).
// Only the word is kept, never the User-Agent itself.
import type { PushPlatform } from '@solar/shared'

export const platformFromUserAgent = (userAgent: string | undefined): PushPlatform => {
  if (userAgent === undefined) return 'other'
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios'
  if (/Android/.test(userAgent)) return 'android'
  return 'other'
}
