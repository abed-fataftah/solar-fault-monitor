import { isLocale, setLanguage } from '@/i18n'

// `/ui?lng=ar&frame=1`: the phone frame opens in the parent's language and
// without the width toggle.
const params = (): URLSearchParams => new URLSearchParams(window.location.search)

export const isFramed = (): boolean => params().get('frame') === '1'

export const applyShowcaseParams = (): void => {
  const lng = params().get('lng')
  if (lng !== null && isLocale(lng)) setLanguage(lng)
}
