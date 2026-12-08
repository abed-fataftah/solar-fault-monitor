import { useTranslation } from 'react-i18next'
import { chooseLanguage, currentLocale, otherLocale } from '@/i18n'
import { Button } from './button'

/** Shows the other language's name and switches to it, with `lang` and `dir`. */
export function LanguageButton() {
  const { t } = useTranslation()
  const next = otherLocale(currentLocale())
  return (
    <Button
      variant="secondary"
      className="h-11 min-w-14 px-3.5"
      aria-label={t('lang.switchLabel')}
      onClick={() => chooseLanguage(next)}
    >
      <span lang={next}>{t('lang.switch')}</span>
    </Button>
  )
}
