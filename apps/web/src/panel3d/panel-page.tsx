import { FaultIdParamSchema } from '@solar/shared'
import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { liveView } from '@/live/live-model'
import { LiveHeader } from '@/live/live-header'
import { useLiveData } from '@/live/live-context'
import { AppShell } from '@/ui/app-shell'
import { CauseSheet } from '@/ui/cause-sheet'
import { FaultCard } from '@/ui/fault-card'
import { FaultChips } from '@/ui/fault-chip'
import { Toast } from '@/ui/toast'
import { PanelView } from './panel-view'
import { usePanelFocus } from './use-panel-focus'

const FAULT_PARAM = 'fault'

/** `?fault=<id>` as a positive integer; anything else is ignored. */
const requestedFault = (params: URLSearchParams): number | null => {
  const parsed = FaultIdParamSchema.safeParse({ id: params.get(FAULT_PARAM) ?? undefined })
  return parsed.success ? parsed.data.id : null
}

/**
 * `/panel`, the 3D panel screen (spec 0007): the header of the Live screen,
 * the scene, a chip per open fault when there are two or more, and the
 * focused fault's card with its cause sheet.
 */
export function PanelPage() {
  const { t } = useTranslation()
  const { query, link } = useLiveData()
  const view = liveView(query.data, link)
  const hasSnapshot = query.data !== undefined
  const focus = usePanelFocus(hasSnapshot ? view.faults : null)
  const focused = view.faults.find((fault) => fault.id === focus.focusId) ?? null

  const [params, setParams] = useSearchParams()
  const [clearedToast, setClearedToast] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)

  // The `?fault` param, consumed exactly once the snapshot exists (AC-7): an
  // open fault takes focus and the camera; a cleared one leaves focus to
  // `pickFocus` and says so. Then the param goes, so reload or Back never repeat it.
  const requested = hasSnapshot ? requestedFault(params) : null
  const requestedOpen = view.faults.some((fault) => fault.id === requested)
  // The toast is decided while rendering, once per requested id.
  const [toastFor, setToastFor] = useState<number | null>(null)
  if (requested !== null && !requestedOpen && requested !== toastFor) {
    setToastFor(requested)
    setClearedToast(true)
  }

  const hasParam = params.has(FAULT_PARAM)
  const consumeParam = useEffectEvent(() => {
    if (requested !== null && requestedOpen) focus.select(requested)
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete(FAULT_PARAM)
        return next
      },
      { replace: true },
    )
  })
  useEffect(() => {
    if (hasSnapshot && hasParam) consumeParam()
  }, [hasSnapshot, hasParam])

  return (
    <AppShell header={<LiveHeader view={view} />}>
      <div className="flex flex-col gap-4 pt-2">
        <h1 className="px-1 text-title font-medium">{t('tabs.panel')}</h1>
        <PanelView focusId={focus.focusId} focusSeq={focus.focusSeq} onTouch={focus.touch} />
        {view.faults.length >= 2 && (
          <FaultChips
            faults={view.faults}
            value={focus.focusId}
            onValueChange={focus.select}
            label={t('panel.openFaults')}
          />
        )}
        {focused !== null && (
          <FaultCard key={focused.id} fault={focused} onOpenCause={() => setSheetOpen(true)} />
        )}
      </div>
      <CauseSheet fault={focused} open={sheetOpen} onOpenChange={setSheetOpen} />
      <Toast title={t('panel.faultCleared')} open={clearedToast} onOpenChange={setClearedToast} />
    </AppShell>
  )
}
