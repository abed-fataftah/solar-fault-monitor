import {
  BOARD_LIMIT_KEYS,
  LIMIT_RANGES,
  type BoardLimitKey,
  type LimitStatus,
  type LimitsView,
} from '@solar/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { LiveHeader } from '@/live/live-header'
import { liveView } from '@/live/live-model'
import { useLiveData } from '@/live/live-context'
import { useNow } from '@/live/use-live'
import { AppShell } from '@/ui/app-shell'
import { Button } from '@/ui/button'
import { icons } from '@/ui/icons'
import { LimitField } from '@/ui/limit-field'
import { announce } from '@/ui/live-region'
import { Skeleton } from '@/ui/skeleton'
import { Toast } from '@/ui/toast'
import { bidiComponents } from '@/ui/trans-components'
import { forgetAdminKey, readAdminKey, saveAdminKey } from './admin-key'
import {
  LIMIT_FIELDS,
  canStep,
  checkForm,
  clearText,
  defaultEdits,
  fieldText,
  formatLimit,
  isBoardKey,
  isDirty,
  limitBadges,
  parseLimit,
  startValues,
  stepLimit,
  validateLimit,
  type FieldError,
  type LimitEdits,
  type LimitField as Field,
  type LimitValues,
} from './limits-model'
import { LIMITS_QUERY_KEY, saveLimits, useLimits } from './use-limits'

/** How often the badges look at the clock, for the 2 minute rule (spec 0014, AC-11). */
const BADGE_TICK_MS = 15_000

const sameValues = (a: LimitValues | null, b: LimitValues): boolean =>
  a !== null && LIMIT_FIELDS.every((field) => a[field] === b[field])

type FormState = { readonly base: LimitValues | null; readonly edits: LimitEdits }
type KeyPrompt = 'hidden' | 'ask' | 'wrong'

/**
 * `/limits` (spec 0014, AC-10 to AC-13): the four fault limits with their
 * steppers, whether the board has taken each one, and the save with the
 * admin key. Inside `LiveLayout`, so `board` stays live.
 */
export function LimitsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const live = useLiveData()
  const limits = useLimits()
  const view = liveView(live.query.data, live.link)

  return (
    <AppShell activeTab={null} tabBar={false} header={<LiveHeader view={view} />}>
      <div className="flex flex-col gap-5 pt-2">
        <div className="flex flex-col gap-3">
          <Button variant="secondary" className="self-start" onClick={() => void navigate(-1)}>
            <icons.back aria-hidden="true" className="rtl:rotate-180" />
            {t('limits.back')}
          </Button>
          <div className="flex flex-col gap-1 px-1">
            <h1 className="text-title font-medium">{t('limits.title')}</h1>
            <p className="max-w-prose text-body text-muted-foreground">{t('limits.intro')}</p>
          </div>
        </div>

        {limits.data !== undefined ? (
          <LimitsForm view={limits.data} />
        ) : limits.isError ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-card bg-card p-5">
            <p className="text-body">{t('limits.error')}</p>
            <Button variant="secondary" onClick={() => void limits.refetch()}>
              {t('limits.retry')}
            </Button>
          </div>
        ) : (
          <LimitsSkeleton />
        )}
      </div>
    </AppShell>
  )
}

function LimitsForm({ view }: { readonly view: LimitsView }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { query, onlineSince } = useLiveData()
  const board = query.data?.board
  const idPrefix = useId()

  // The starting values move with the stream; your edits stay while unsaved (AC-13).
  const start = startValues(view, board?.limits ?? null)
  const [form, setForm] = useState<FormState>({ base: start, edits: {} })
  if (!sameValues(form.base, start)) {
    const keep = form.base !== null && isDirty(form.edits, form.base)
    setForm({ base: start, edits: keep ? form.edits : {} })
  }
  const edits = form.edits

  const [serverFields, setServerFields] = useState<readonly Field[]>([])
  const [attempted, setAttempted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  // With storage blocked, the key lives in this state for the visit only (AC-12).
  const [adminKey, setAdminKey] = useState<string | null>(() => readAdminKey())
  const [keyPrompt, setKeyPrompt] = useState<KeyPrompt>('hidden')
  const [keyText, setKeyText] = useState('')
  const [keyMissing, setKeyMissing] = useState(false)
  const keyInput = useRef<HTMLInputElement>(null)

  const now = useNow(true, BADGE_TICK_MS)
  const badges =
    board === undefined ? null : limitBadges(view, board, new Date(onlineSince), new Date(now))
  useAnnounceBadges(badges)

  const dirty = isDirty(edits, start)
  const check = checkForm(edits, start)

  const errorFor = (field: Field): FieldError | null => {
    if (serverFields.includes(field)) return { kind: 'server' }
    // A field shows its error once you touched it, or after a save attempt.
    if (edits[field] === undefined && !attempted) return null
    return validateLimit(field, fieldText(field, edits, start))
  }

  const edit = (field: Field, text: string) => {
    setForm((current) => ({ ...current, edits: { ...current.edits, [field]: text } }))
    setServerFields((fields) => fields.filter((f) => f !== field))
    setSaveFailed(false)
  }

  const step = (field: Field, direction: -1 | 1) => {
    const value = parseLimit(fieldText(field, edits, start))
    if (value === null) return
    edit(field, formatLimit(field, stepLimit(field, value, direction)))
  }

  const submit = async (key: string) => {
    setAttempted(true)
    if (!check.ok) return
    setSaving(true)
    setSaveFailed(false)
    const result = await saveLimits(check.values, key)
    setSaving(false)
    if (result.ok) {
      queryClient.setQueryData(LIMITS_QUERY_KEY, result.view)
      setForm({ base: startValues(result.view, board?.limits ?? null), edits: {} })
      setServerFields([])
      setAttempted(false)
      setToast(t('limits.saved'))
      return
    }
    switch (result.error) {
      case 'unauthorized':
        // A wrong key is forgotten; your edits stay (AC-12).
        forgetAdminKey()
        setAdminKey(null)
        setKeyText('')
        setKeyPrompt('wrong')
        return
      case 'invalid':
        setServerFields(result.fields)
        return
      case 'failed':
        setSaveFailed(true)
        return
      default:
        return result satisfies never
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    if (keyPrompt !== 'hidden') {
      const key = keyText.trim()
      if (key === '') {
        setKeyMissing(true)
        keyInput.current?.focus()
        return
      }
      saveAdminKey(key)
      setAdminKey(key)
      setKeyPrompt('hidden')
      setKeyMissing(false)
      void submit(key)
      return
    }
    if (!dirty) return
    if (!check.ok) {
      setAttempted(true)
      return
    }
    if (adminKey === null) {
      setKeyPrompt('ask')
      return
    }
    void submit(adminKey)
  }

  // Focus the key field when it appears, so you can type at once.
  useEffect(() => {
    if (keyPrompt !== 'hidden') keyInput.current?.focus()
  }, [keyPrompt])

  const forgetKey = () => {
    forgetAdminKey()
    setAdminKey(null)
    setToast(t('limits.key.forgotten'))
  }

  const errorText = (error: FieldError | null): string | null => {
    if (error === null) return null
    switch (error.kind) {
      case 'required':
      case 'notNumber':
      case 'server':
        return t(`limits.errors.${error.kind}`)
      case 'range':
        return t('limits.errors.range', { min: error.min, max: error.max })
      case 'step':
        return t('limits.errors.step', { step: error.step })
      default:
        return error satisfies never
    }
  }

  const renderField = (field: Field) => {
    const text = fieldText(field, edits, start)
    const range = LIMIT_RANGES[field]
    const unit = t(`limits.units.${field}`)
    const clears = isBoardKey(field) ? clearText(field, text) : null
    return (
      <LimitField
        id={`${idPrefix}-${field}`}
        label={t(`limits.fields.${field}`)}
        unit={unit}
        value={text}
        inputMode={field === 'sh' || field === 'offlineAfterS' ? 'numeric' : 'decimal'}
        onChange={(next) => edit(field, next)}
        onStep={(direction) => step(field, direction)}
        canDecrease={canStep(field, text, -1)}
        canIncrease={canStep(field, text, 1)}
        range={
          <Trans
            i18nKey="limits.range"
            values={{
              // Range ends read as plain numbers: "30 to 80 °C", "0.5 to 20 W" (AC-10).
              min: String(range.min),
              max: String(range.max),
              unit,
            }}
            components={bidiComponents}
          />
        }
        {...(isBoardKey(field)
          ? {
              clears:
                clears === null ? (
                  t('limits.clearsUnknown')
                ) : (
                  <Trans
                    i18nKey={`limits.clears.${field}`}
                    values={{ value: clears, unit }}
                    components={bidiComponents}
                  />
                ),
              ...(badges === null ? {} : { status: badges[field] }),
            }
          : {})}
        error={errorText(errorFor(field))}
        disabled={saving}
      />
    )
  }

  const boardHeading = `${idPrefix}-board`
  const serverHeading = `${idPrefix}-server`

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      {view.set === null && (
        <p className="flex items-center gap-2 rounded-tile bg-surface-raised px-4 py-3 text-small text-muted-foreground">
          <icons.limitApplied aria-hidden="true" className="size-4 shrink-0" />
          {t('limits.boardOwn')}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <section
          aria-labelledby={boardHeading}
          className="flex flex-col gap-1 rounded-card bg-card p-5"
        >
          <h2 id={boardHeading} className="text-card-title font-semibold">
            {t('limits.boardSection')}
          </h2>
          <p className="text-small text-muted-foreground">{t('limits.boardSectionHint')}</p>
          <div className="mt-3 flex flex-col divide-y divide-border">
            {BOARD_LIMIT_KEYS.map((key) => (
              <div key={key} className="py-4 first:pt-1 last:pb-0">
                {renderField(key)}
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section
            aria-labelledby={serverHeading}
            className="flex flex-col gap-1 rounded-card bg-card p-5"
          >
            <h2 id={serverHeading} className="text-card-title font-semibold">
              {t('limits.serverSection')}
            </h2>
            <p className="text-small text-muted-foreground">{t('limits.serverSectionHint')}</p>
            <div className="mt-4">{renderField('offlineAfterS')}</div>
          </section>

          <div className="flex flex-col gap-3 rounded-card bg-card p-5">
            {keyPrompt === 'hidden' ? (
              <>
                <Button type="submit" size="block" disabled={!dirty || !check.ok || saving}>
                  {saving ? t('limits.saving') : t('limits.save')}
                </Button>
                <Button
                  variant="secondary"
                  size="block"
                  disabled={saving}
                  onClick={() => {
                    setForm((current) => ({ ...current, edits: defaultEdits() }))
                    setServerFields([])
                    setSaveFailed(false)
                  }}
                >
                  {t('limits.defaults')}
                </Button>
              </>
            ) : (
              <AdminKeyField
                id={`${idPrefix}-key`}
                inputRef={keyInput}
                value={keyText}
                onChange={(next) => {
                  setKeyText(next)
                  setKeyMissing(false)
                }}
                wrong={keyPrompt === 'wrong'}
                missing={keyMissing}
                onCancel={() => {
                  setKeyPrompt('hidden')
                  setKeyMissing(false)
                }}
              />
            )}
            {saveFailed && (
              <p role="alert" className="text-small text-critical-foreground">
                {t('limits.saveFailed')}
              </p>
            )}
            {adminKey !== null && keyPrompt === 'hidden' && (
              <button
                type="button"
                onClick={forgetKey}
                className="min-h-11 self-center rounded-full px-3 text-small text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
              >
                {t('limits.key.forget')}
              </button>
            )}
          </div>
        </div>
      </div>

      <Toast
        title={toast ?? ''}
        open={toast !== null}
        onOpenChange={(open) => {
          if (!open) setToast(null)
        }}
      />
    </form>
  )
}

type AdminKeyFieldProps = {
  readonly id: string
  readonly inputRef: RefObject<HTMLInputElement | null>
  readonly value: string
  readonly onChange: (text: string) => void
  readonly wrong: boolean
  readonly missing: boolean
  readonly onCancel: () => void
}

/** Asked once per phone, before the first save (spec 0014, AC-12). */
function AdminKeyField({
  id,
  inputRef,
  value,
  onChange,
  wrong,
  missing,
  onCancel,
}: AdminKeyFieldProps) {
  const { t } = useTranslation()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const error = wrong ? t('limits.key.wrong') : missing ? t('limits.key.required') : null
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="flex items-center gap-2 text-body font-medium">
          <icons.adminKey aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          {t('limits.key.label')}
        </label>
        <p id={hintId} className="text-small text-muted-foreground">
          {t('limits.key.hint')}
        </p>
      </div>
      <input
        ref={inputRef}
        id={id}
        type="password"
        autoComplete="off"
        value={value}
        aria-invalid={error !== null}
        aria-describedby={error === null ? hintId : `${hintId} ${errorId}`}
        onChange={(event) => onChange(event.target.value)}
        className={
          error === null
            ? 'min-h-11 rounded-full border border-input bg-background px-4 text-body transition-colors focus-visible:border-ring'
            : 'min-h-11 rounded-full border border-border-critical bg-background px-4 text-body transition-colors focus-visible:border-ring'
        }
      />
      {error !== null && (
        <p id={errorId} role="alert" className="text-small text-critical-foreground">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="flex-1">
          {t('limits.key.continue')}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {t('limits.key.cancel')}
        </Button>
      </div>
    </div>
  )
}

/** Reads a badge change out once through the live region, never on the first render (AC-15). */
function useAnnounceBadges(badges: Readonly<Record<BoardLimitKey, LimitStatus>> | null): void {
  const { t } = useTranslation()
  const previous = useRef(badges)
  useEffect(() => {
    const before = previous.current
    previous.current = badges
    if (before === null || badges === null) return
    const changed = BOARD_LIMIT_KEYS.filter((key) => before[key] !== badges[key])
    if (changed.length === 0) return
    announce(
      changed
        .map((key) =>
          t('limits.announce', {
            field: t(`limits.fields.${key}`),
            status: t(`limits.status.${badges[key]}`),
          }),
        )
        .join('. '),
    )
  }, [badges, t])
}

function LimitsSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <p role="status" className="sr-only">
        {t('limits.loading')}
      </p>
      {[3, 1].map((rows, card) => (
        <div key={card} aria-hidden="true" className="flex flex-col gap-5 rounded-card bg-card p-5">
          <Skeleton size="label" className="w-32" />
          {Array.from({ length: rows }, (_, row) => (
            <div key={row} className="flex flex-col gap-3">
              <Skeleton size="label" />
              <div className="flex items-center gap-2">
                <span className="size-11 shrink-0 rounded-full bg-surface-raised" />
                <span className="h-11 flex-1 rounded-full bg-surface-raised" />
                <span className="size-11 shrink-0 rounded-full bg-surface-raised" />
              </div>
              <Skeleton size="label" className="w-40" />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
