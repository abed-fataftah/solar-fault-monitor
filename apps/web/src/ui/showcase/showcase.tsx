import {
  CHART_RANGES,
  type ChartRange,
  type FaultDto,
  type BoardLimitKey,
  type LimitStatus,
} from '@solar/shared'
import { useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { currentLocale } from '@/i18n'
import { AppShell } from '../app-shell'
import { Button } from '../button'
import { CauseSheet } from '../cause-sheet'
import { cn } from '../cn'
import { PanelFallback } from '@/panel3d/panel-fallback'
import { FaultDetails } from '@/alerts/fault-details'
import { ChartsBody, ChartsError, ChartsLoading } from '@/charts/charts-page'
import { HistoryEmpty, HistoryError, HistoryList, HistoryLoading } from '@/history/history-page'
import { FaultCard } from '../fault-card'
import { FaultChips } from '../fault-chip'
import { icons } from '../icons'
import { HistoryRow } from '../history-row'
import { LanguageButton } from '../language-button'
import { LimitField } from '../limit-field'
import { announce } from '../live-region'
import { PanelThumb } from '../panel-thumb'
import type { PanelPart } from '../fault-part'
import { SegmentedControl } from '../segmented-control'
import { StatusBadge } from '../status-badge'
import { Switch } from '../switch'
import { TabBar } from '../tab-bar'
import { Toast } from '../toast'
import { bidiComponents } from '../trans-components'
import { ValueTile } from '../value-tile'
import { isFramed } from './params'
import * as sample from './samples'
import { SHOWCASE_MARKER, showcaseStrings } from './strings'

// Dev only (`pnpm dev`, path /ui): every component in every state, in both
// directions. main.tsx imports this behind import.meta.env.DEV.

const FRAMED = isFramed()

const PARTS: readonly PanelPart[] = [
  'junction_box',
  'cells_shaded',
  'cells_all',
  'wiring',
  'controller',
]

export function Showcase() {
  useTranslation() // re-render on language change
  const s = showcaseStrings[currentLocale()]
  const [width, setWidth] = useState<'phone' | 'full'>('full')

  return (
    <AppShell
      activeTab="live"
      header={
        <>
          <StatusBadge kind="online" />
          <LanguageButton />
        </>
      }
    >
      <div data-showcase={SHOWCASE_MARKER} className="flex flex-col gap-10 pt-2">
        {!FRAMED && (
          <div className="flex flex-col gap-3">
            <h1 className="text-title font-medium">{s.title}</h1>
            <p className="max-w-[65ch] text-body text-muted-foreground">{s.intro}</p>
            <div role="group" aria-label={s.width} className="flex flex-wrap gap-2">
              <Button
                variant={width === 'phone' ? 'primary' : 'secondary'}
                aria-pressed={width === 'phone'}
                onClick={() => setWidth('phone')}
              >
                {s.phone}
              </Button>
              <Button
                variant={width === 'full' ? 'primary' : 'secondary'}
                aria-pressed={width === 'full'}
                onClick={() => setWidth('full')}
              >
                {s.full}
              </Button>
            </div>
          </div>
        )}
        {width === 'phone' && !FRAMED ? (
          // Our own dev page on the same origin; it needs its scripts and modules.
          // oxlint-disable-next-line react/iframe-missing-sandbox
          <iframe
            title={s.frameTitle}
            src={`/ui?frame=1&lng=${currentLocale()}`}
            className="mx-auto h-[844px] w-[390px] rounded-sheet border border-border"
          />
        ) : (
          <Sections />
        )}
      </div>
    </AppShell>
  )
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-card-title font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function State({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2">
      {children}
      <span className="text-micro text-subtle">{label}</span>
    </div>
  )
}

const FORCED_FOCUS = 'outline-2 outline-offset-2 outline-ring'

const LIMIT_SAMPLE_RANGES = {
  ot: ['30', '80'],
  lo: ['0.5', '20'],
  sh: ['15', '54'],
  offlineAfterS: ['10', '600'],
} as const

function ShowcaseClears({
  field,
  value,
}: {
  readonly field: BoardLimitKey
  readonly value: string | undefined
}) {
  const { t } = useTranslation()
  if (value === undefined) return t('limits.clearsUnknown')
  return (
    <Trans
      i18nKey={`limits.clears.${field}`}
      values={{ value, unit: t(`limits.units.${field}`) }}
      components={bidiComponents}
    />
  )
}

/** One limit field in a fixed state, with the real strings (spec 0014, AC-15). */
function ShowcaseLimit({
  field,
  value,
  clears,
  status,
  error,
}: {
  readonly field: keyof typeof LIMIT_SAMPLE_RANGES
  readonly value: string
  readonly clears?: string
  readonly status?: LimitStatus
  readonly error?: string
}) {
  const { t } = useTranslation()
  const unit = t(`limits.units.${field}`)
  const [min, max] = LIMIT_SAMPLE_RANGES[field]
  return (
    <div className="w-full rounded-card bg-card p-5">
      <LimitField
        id={`showcase-limit-${field}-${status ?? 'server'}`}
        label={t(`limits.fields.${field}`)}
        unit={unit}
        value={value}
        inputMode={field === 'sh' || field === 'offlineAfterS' ? 'numeric' : 'decimal'}
        onChange={() => undefined}
        onStep={() => undefined}
        canDecrease
        canIncrease={error === undefined}
        range={
          <Trans i18nKey="limits.range" values={{ min, max, unit }} components={bidiComponents} />
        }
        {...(field === 'offlineAfterS'
          ? {}
          : { clears: <ShowcaseClears field={field} value={clears} /> })}
        {...(status === undefined ? {} : { status })}
        error={error ?? null}
      />
    </div>
  )
}

function Sections() {
  const { t } = useTranslation()
  const s = showcaseStrings[currentLocale()]
  const [alerts, setAlerts] = useState(false)
  const [sheetFault, setSheetFault] = useState<FaultDto | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const openSheet = (fault: FaultDto) => {
    setSheetFault(fault)
    setSheetOpen(true)
  }
  const [toast, setToast] = useState<string | null>(null)
  const [chip, setChip] = useState<number | null>(sample.overheatOpen.id)
  const [demoChip, setDemoChip] = useState<number | null>(sample.panelCutDemo.id)
  const [arrived, setArrived] = useState<FaultDto | null>(null)
  const [range, setRange] = useState<ChartRange>('1h')

  const showToast = (text: string) => {
    setToast(null)
    window.requestAnimationFrame(() => setToast(text))
  }

  const arrive = () => {
    const now = new Date().toISOString()
    setArrived({ ...sample.overheatOpen, id: Date.now(), detectedAt: now, openedAt: now })
    announce(t('faults.overheat.title'))
  }

  const clear = () => {
    if (arrived === null || arrived.clearedAt !== null) return
    setArrived({ ...arrived, clearedAt: new Date().toISOString() })
    announce(t('fault.backToNormal'))
  }

  return (
    <>
      <Section title={s.buttons}>
        <div className="flex flex-wrap gap-4">
          <State label={`${s.primary} · ${s.normal}`}>
            <Button>{t('actions.showOn3d')}</Button>
          </State>
          <State label={s.hover}>
            <Button className="bg-primary-hover">{t('actions.showOn3d')}</Button>
          </State>
          <State label={s.pressed}>
            <Button className="bg-primary-pressed">{t('actions.showOn3d')}</Button>
          </State>
          <State label={s.focus}>
            <Button className={FORCED_FOCUS}>{t('actions.showOn3d')}</Button>
          </State>
          <State label={s.disabled}>
            <Button disabled>{t('actions.turnOnAlerts')}</Button>
          </State>
          <State label={`${s.secondary} · ${s.normal}`}>
            <Button variant="secondary">{t('actions.allFaults')}</Button>
          </State>
          <State label={s.hover}>
            <Button variant="secondary" className="bg-secondary-hover">
              {t('actions.allFaults')}
            </Button>
          </State>
          <State label={s.link}>
            <Button asChild variant="secondary">
              <a href="/history">
                {t('actions.allFaults')}
                <icons.showArrow aria-hidden="true" className="rtl:rotate-180" />
              </a>
            </Button>
          </State>
        </div>
        <div className="max-w-(--layout-max-phone)">
          <State label={s.block}>
            <Button size="block">
              {t('actions.showOn3d')}
              <icons.showArrow aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          </State>
        </div>
      </Section>

      <Section title={s.topBar}>
        <div className="flex flex-wrap items-start gap-3">
          <State label={s.badges}>
            <div className="flex flex-wrap gap-2.5">
              <StatusBadge kind="online" />
              <StatusBadge kind="connecting" />
              <StatusBadge kind="reconnecting" />
              <StatusBadge kind="offline" offlineSeconds={sample.OFFLINE_SECONDS} />
              <StatusBadge kind="night" />
              <StatusBadge kind="demo" />
            </div>
          </State>
          <State label={s.language}>
            <LanguageButton />
          </State>
        </div>
        <div className="flex flex-wrap items-start gap-6">
          <State label={alerts ? s.on : s.off}>
            <Switch checked={alerts} onCheckedChange={setAlerts} label="alerts.label" />
          </State>
          <State label={s.on}>
            <Switch checked onCheckedChange={() => undefined} label="alerts.label" />
          </State>
          <State label={s.focus}>
            <div className="[&_[data-slot=switch]]:outline-2 [&_[data-slot=switch]]:outline-offset-2 [&_[data-slot=switch]]:outline-ring">
              <Switch checked onCheckedChange={() => undefined} label="alerts.label" />
            </div>
          </State>
        </div>
      </Section>

      <Section title={s.tiles}>
        <div className="grid max-w-(--layout-max-phone) grid-cols-2 gap-3">
          <ValueTile
            metric="wattage"
            unit="W"
            value={sample.reading.wattageW}
            state="normal"
            hero
          />
          <ValueTile metric="voltage" unit="V" value={sample.reading.voltageV} state="normal" />
          <ValueTile metric="current" unit="A" value={sample.reading.currentA} state="normal" />
          <ValueTile metric="temperature" unit="°C" value={sample.reading.tempC} state="fault" />
          <ValueTile metric="light" unit="%" value={24} state="fault" severity="warning" />
          <ValueTile
            metric="voltage"
            unit="V"
            value={sample.reading.voltageV}
            state="stale"
            staleAt={sample.staleAt}
          />
          <ValueTile metric="light" unit="%" value={null} state="loading" />
        </div>
        <p className="text-micro text-subtle">
          {[s.hero, s.normal, s.normal, s.fault, s.faultWarning, s.stale, s.loading].join(' · ')}
        </p>
      </Section>

      <Section title={s.tabs}>
        <div className="max-w-(--layout-max-phone)">
          <TabBar activeKey="live" placement="inline" className="hidden lg:block" />
        </div>
        <p className="text-micro text-subtle">{s.tabsNote}</p>
      </Section>

      <Section title={s.faults}>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <State label={s.critical}>
            <FaultCard
              fault={sample.overheatOpen}
              onOpenCause={() => openSheet(sample.overheatOpen)}
              onShow={() => showToast(s.showOn3dNote)}
            />
          </State>
          <State label={s.warning}>
            <FaultCard
              fault={sample.shadingOpen}
              onOpenCause={() => openSheet(sample.shadingOpen)}
            />
          </State>
          <State label={s.cleared}>
            <FaultCard fault={sample.overheatCleared} />
          </State>
          <State label={s.demo}>
            <FaultCard fault={sample.panelCutDemo} />
          </State>
          <State label={s.noLimit}>
            <FaultCard fault={sample.lowOutputNoLimit} />
          </State>
          <State label={s.offline}>
            <FaultCard fault={sample.offlineOpen} />
          </State>
        </div>
        <div className="flex max-w-(--layout-max-phone) flex-col gap-3">
          <span className="text-micro text-subtle">{s.live}</span>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={arrive}>
              {s.arrive}
            </Button>
            <Button
              variant="secondary"
              onClick={clear}
              disabled={arrived === null || arrived.clearedAt !== null}
            >
              {s.clear}
            </Button>
          </div>
          {arrived !== null && (
            <FaultCard
              key={arrived.id}
              fault={arrived}
              large
              onOpenCause={() => openSheet(arrived)}
              onShow={() => showToast(s.showOn3dNote)}
            />
          )}
        </div>
      </Section>

      <Section title={s.history}>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <State label={s.critical}>
            <HistoryRow fault={sample.overheatOpen} />
          </State>
          <State label={s.warning}>
            <HistoryRow fault={sample.shadingOpen} />
          </State>
          <State label={s.cleared}>
            <HistoryRow fault={sample.overheatCleared} />
          </State>
          <State label={s.demoOpen}>
            <HistoryRow fault={sample.panelCutDemo} />
          </State>
          <State label={s.demoCleared}>
            <HistoryRow fault={sample.panelCutDemoCleared} />
          </State>
          <State label={s.laterDay}>
            <HistoryRow fault={sample.overheatNextDay} />
          </State>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <State label={s.historyList}>
            <HistoryList faults={sample.historyList} now={sample.historyNow} />
          </State>
          <State label={s.details}>
            <FaultDetails fault={sample.overheatSent} />
          </State>
          <State label={s.emptyAll}>
            <HistoryEmpty showDemo />
          </State>
          <State label={s.emptyReal}>
            <HistoryEmpty showDemo={false} />
          </State>
          <State label={s.historyLoading}>
            <HistoryLoading />
          </State>
          <State label={s.historyError}>
            <HistoryError onRetry={() => showToast(s.historyError)} />
          </State>
        </div>
      </Section>

      <Section title={s.charts}>
        <State label={s.segmented}>
          <SegmentedControl
            label={t('charts.range')}
            value={range}
            onChange={setRange}
            options={CHART_RANGES.map((value) => ({ value, label: t(`charts.ranges.${value}`) }))}
            className="w-[358px] max-w-full"
          />
        </State>
        <div className="grid gap-6 md:grid-cols-2">
          <State label={s.chartFull}>
            <div className="w-[358px] max-w-full">
              <ChartsBody
                series={sample.chartSeries}
                reading={null}
                limits={sample.chartLimits}
                online
                nowMs={sample.chartNow}
                initialCrosshair={sample.chartCrosshair}
              />
            </div>
          </State>
          <State label={s.chartEmpty}>
            <div className="w-[358px] max-w-full">
              <ChartsBody
                series={sample.emptyChartSeries}
                reading={null}
                limits={sample.chartLimits}
                online={false}
                nowMs={sample.chartNow}
              />
            </div>
          </State>
          <State label={s.chartLoading}>
            <div className="w-[358px] max-w-full">
              <ChartsLoading />
            </div>
          </State>
          <State label={s.chartError}>
            <ChartsError onRetry={() => showToast(s.chartError)} />
          </State>
        </div>
      </Section>

      <Section title={s.limits}>
        <div className="grid w-full gap-6 md:grid-cols-2">
          <State label={s.limitApplied}>
            <ShowcaseLimit field="ot" value="45.0" clears="41.0" status="applied" />
          </State>
          <State label={s.limitWaiting}>
            <ShowcaseLimit field="lo" value="2.55" clears="3.06" status="waiting" />
          </State>
          <State label={s.limitOffline}>
            <ShowcaseLimit field="sh" value="32" clears="37" status="offline" />
          </State>
          <State label={s.limitNotTaken}>
            <ShowcaseLimit field="ot" value="35.0" clears="31.0" status="not_taken" />
          </State>
          <State label={s.limitInvalid}>
            <ShowcaseLimit
              field="sh"
              value="56"
              status="applied"
              error={t('limits.errors.range', { min: 15, max: 54 })}
            />
          </State>
          <State label={s.limitServer}>
            <ShowcaseLimit field="offlineAfterS" value="30" />
          </State>
        </div>
        <State label={s.limitGear}>
          <Button variant="secondary" className="size-11 px-0" aria-label={t('limits.open')}>
            <icons.limits aria-hidden="true" />
          </Button>
        </State>
      </Section>

      <Section title={s.thumbs}>
        <div className="flex flex-wrap gap-6">
          {PARTS.map((part) => (
            <State key={part} label={part}>
              <div className="flex gap-3">
                <PanelThumb part={part} severity="critical" />
                <PanelThumb part={part} severity="warning" />
              </div>
            </State>
          ))}
          <State label={s.calm}>
            <div className="flex items-end gap-3">
              <PanelThumb part={null} />
              <PanelThumb part="junction_box" />
              <PanelThumb part="junction_box" severity="critical" large />
            </div>
          </State>
        </div>
      </Section>

      <Section title={s.panel3d}>
        <div className="flex flex-col gap-4">
          <State label={s.chips}>
            <FaultChips
              faults={[sample.overheatOpen, sample.shadingOpen, sample.offlineOpen]}
              value={chip}
              onValueChange={setChip}
              label={t('panel.openFaults')}
            />
          </State>
          <State label={s.chipsDemo}>
            <FaultChips
              faults={[sample.panelCutDemo, sample.shadingOpen]}
              value={demoChip}
              onValueChange={setDemoChip}
              label={t('panel.openFaults')}
            />
          </State>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <State label={s.fallbackUnavailable}>
            <PanelFallback
              reason="unavailable"
              part="junction_box"
              severity="critical"
              className="aspect-[4/3] w-full rounded-card"
            />
          </State>
          <State label={s.fallbackLost}>
            <PanelFallback
              reason="lost"
              part="cells_shaded"
              severity="warning"
              onReload={() => showToast(t('panel.reload'))}
              className="aspect-[4/3] w-full rounded-card"
            />
          </State>
          <State label={s.fallbackCalm}>
            <PanelFallback
              reason="unavailable"
              part={null}
              className="aspect-[4/3] w-full rounded-card"
            />
          </State>
        </div>
      </Section>

      <Section title={s.overlays}>
        <div className={cn('flex flex-wrap gap-2')}>
          <Button variant="secondary" onClick={() => openSheet(sample.overheatOpen)}>
            {s.openSheet}
          </Button>
          <Button variant="secondary" onClick={() => showToast(t('alerts.on'))}>
            {s.showToast}
          </Button>
        </div>
      </Section>

      <CauseSheet
        fault={sheetFault}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onShow={() => {
          setSheetOpen(false)
          showToast(s.showOn3dNote)
        }}
      />
      <Toast
        title={toast ?? ''}
        open={toast !== null}
        onOpenChange={(open) => {
          if (!open) setToast(null)
        }}
      />
    </>
  )
}
