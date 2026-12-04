import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLiveData } from '@/live/live-context'
import { Button } from '@/ui/button'
import { cn } from '@/ui/cn'
import { faultPart } from '@/ui/fault-part'
import { icons } from '@/ui/icons'
import { prefersReducedMotion } from '@/ui/motion'
import { PanelFallback } from './panel-fallback'
import { panelView } from './panel-model'
import type { CameraCommand } from './panel-scene'

// The 3D chunk: three, fiber and drei load only when a PanelView mounts.
const PanelScene = lazy(() => import('./panel-scene').then((m) => ({ default: m.PanelScene })))

/** One rotate button press: 45° around the target. */
const ROTATE_STEP = Math.PI / 4

/**
 * The scene states (spec 0007, State transitions). `checking` is the
 * `useState` initialiser; `unavailable` covers no WebGL and a failed chunk or
 * Canvas, `lost` a lost WebGL context.
 */
type SceneState = 'loading' | 'ready' | 'unavailable' | 'lost'

/** Tries `webgl2`, then `webgl`, on a throwaway canvas. */
const canUseWebGL = (): boolean => {
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return context !== null
  } catch {
    return false
  }
}

/** Dev only: `/panel?debug` shows the drawn frame count (stripped from production). */
const wantsFrameCounter = (): boolean =>
  import.meta.env.DEV && new URLSearchParams(window.location.search).has('debug')

export type PanelViewProps = {
  /** The focused open fault, or `null`. */
  readonly focusId: number | null
  /** Bumped by the owner to ask for a camera move to the focused part. */
  readonly focusSeq: number
  /** Called on every touch of the controls and the view buttons. */
  readonly onTouch: () => void
  readonly className?: string
}

/**
 * The 3D panel as used by both screens (spec 0007): the WebGL check, the lazy
 * scene under an error boundary, the skeleton, the label overlay, the view
 * buttons, and the 2D fallback.
 */
export function PanelView({ focusId, focusSeq, onTouch, className }: PanelViewProps) {
  const { t } = useTranslation()
  const { query, link } = useLiveData()
  const model = panelView(query.data, link, focusId)
  const focusPart = model.focus === null ? null : faultPart(model.focus.type)

  const [state, setState] = useState<SceneState>(() => (canUseWebGL() ? 'loading' : 'unavailable'))
  const [reducedMotion] = useState(prefersReducedMotion)
  const [frameCounter] = useState(wantsFrameCounter)
  const [canvasKey, setCanvasKey] = useState(0)
  const [command, setCommand] = useState<CameraCommand | null>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const frames = useRef<HTMLOutputElement>(null)

  const remount = useCallback(() => {
    setState('loading')
    setCanvasKey((key) => key + 1)
  }, [])

  // Writes the dev frame count straight into its node: no React render per frame.
  const showFrames = useCallback((count: number) => {
    if (frames.current !== null) frames.current.textContent = String(count)
  }, [])

  // After a lost context the scene also comes back when the app returns to the front.
  useEffect(() => {
    if (state !== 'lost') return
    const onVisible = () => {
      if (document.visibilityState === 'visible') remount()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [state, remount])

  const press = (next: { kind: 'home' } | { kind: 'rotate'; deltaRad: number }) => {
    onTouch()
    setCommand((prev) => ({ ...next, seq: (prev?.seq ?? 0) + 1 }))
  }

  const showScene = state === 'loading' || state === 'ready' || state === 'lost'

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="relative h-[min(75vw,62dvh)] w-full overflow-hidden rounded-card lg:h-[min(45vw,70dvh)]">
        {showScene && (
          <SceneBoundary onError={() => setState('unavailable')}>
            <Suspense fallback={null}>
              <div
                role="img"
                aria-label={t('panel.sceneLabel')}
                className={cn('absolute inset-0', state === 'lost' && 'invisible')}
              >
                <PanelScene
                  key={canvasKey}
                  model={model}
                  focusPart={focusPart}
                  focusSeq={focusSeq}
                  command={command}
                  overlay={overlay}
                  reducedMotion={reducedMotion}
                  onTouch={onTouch}
                  onReady={() => setState('ready')}
                  onLost={() => setState('lost')}
                  onRestored={remount}
                  onFrame={frameCounter ? showFrames : undefined}
                />
              </div>
            </Suspense>
          </SceneBoundary>
        )}
        {/* Labels: physical like the scene, so never mirrored. */}
        <div
          ref={overlay}
          dir="ltr"
          className={cn('pointer-events-none absolute inset-0', state !== 'ready' && 'invisible')}
        />
        {state === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-card">
            <p role="status" className="text-body text-muted-foreground">
              {t('common.loading')}
            </p>
          </div>
        )}
        {(state === 'unavailable' || state === 'lost') && (
          <PanelFallback
            reason={state}
            part={focusPart}
            severity={model.focus?.severity}
            onReload={remount}
            className="absolute inset-0"
          />
        )}
        {frameCounter && (
          <output
            ref={frames}
            aria-hidden="true"
            className="absolute top-2 start-2 rounded-chip bg-surface-raised px-2 text-micro tabular-nums"
          />
        )}
      </div>

      {state === 'ready' && (
        // The order follows the layout; each button keeps its physical meaning.
        <div role="group" aria-label={t('panel.viewControls')} className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => press({ kind: 'rotate', deltaRad: -ROTATE_STEP })}
          >
            <icons.rotateLeft aria-hidden="true" />
            {t('panel.rotateLeft')}
          </Button>
          <Button
            variant="secondary"
            onClick={() => press({ kind: 'rotate', deltaRad: ROTATE_STEP })}
          >
            <icons.rotateRight aria-hidden="true" />
            {t('panel.rotateRight')}
          </Button>
          <Button variant="secondary" onClick={() => press({ kind: 'home' })}>
            <icons.resetView aria-hidden="true" />
            {t('panel.resetView')}
          </Button>
        </div>
      )}
    </div>
  )
}

type BoundaryProps = { readonly children: ReactNode; readonly onError: () => void }

/**
 * Catches a 3D chunk that fails to load or a Canvas that cannot start. React
 * only offers error boundaries as classes, so this is the one class here.
 */
class SceneBoundary extends Component<BoundaryProps, { readonly failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override componentDidCatch() {
    this.props.onError()
  }

  override render() {
    return this.state.failed ? null : this.props.children
  }
}
