// The lazy 3D chunk (spec 0007): everything that imports three, fiber or drei
// lives behind this file, loaded only when a scene is shown.
import { formatValue } from '@solar/shared'
import { ContactShadows, Html, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  type ComponentRef,
  type RefObject,
} from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { currentLocale } from '@/i18n'
import type { PanelPart } from '@/ui/fault-part'
import { cn } from '@/ui/cn'
import { formatClock } from '@/ui/format'
import { metricIcons } from '@/ui/icons'
import { easings, durations } from '@/ui/motion'
import { colors } from '@/ui/tokens'
import { bidiComponents } from '@/ui/trans-components'
import {
  cubicBezier,
  FIELD_OF_VIEW,
  HOME_VIEW,
  lerpView,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  rotateView,
  viewFor,
  type View,
} from './camera'
import type { LabelView, PanelViewModel, Vec3 } from './panel-model'
import { Cells } from './parts/cells'
import { Controller } from './parts/controller'
import { Frame } from './parts/frame'
import { makeHaloTexture } from './parts/halo-texture'
import { JunctionBox } from './parts/junction-box'
import { Wiring } from './parts/wiring'
import { CONTACT_SHADOW, LIGHT, PANEL_LEAN } from './scene-style'

/** A rotate or reset button press; `seq` grows with every press. */
export type CameraCommand =
  | { readonly seq: number; readonly kind: 'rotate'; readonly deltaRad: number }
  | { readonly seq: number; readonly kind: 'home' }

export type PanelSceneProps = {
  readonly model: PanelViewModel
  /** The focused fault's part; `null` frames the whole panel. */
  readonly focusPart: PanelPart | null
  /** Bumped by the owner to ask for a camera move to `focusPart`. */
  readonly focusSeq: number
  readonly command: CameraCommand | null
  /** The DOM layer over the canvas that holds the labels. */
  readonly overlay: RefObject<HTMLDivElement | null>
  readonly reducedMotion: boolean
  readonly onTouch: () => void
  readonly onReady: () => void
  readonly onLost: () => void
  readonly onRestored: () => void
  /** Dev only: told the running count each time a frame is drawn. */
  readonly onFrame?: (count: number) => void
}

export function PanelScene({
  model,
  focusPart,
  focusSeq,
  command,
  overlay,
  reducedMotion,
  onTouch,
  onReady,
  onLost,
  onRestored,
  onFrame,
}: PanelSceneProps) {
  const halo = useMemo(() => makeHaloTexture(), [])
  useEffect(() => () => halo.dispose(), [halo])

  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      camera={{ fov: FIELD_OF_VIEW, position: [...HOME_VIEW.position] }}
      onCreated={({ gl, invalidate }) => {
        const canvas = gl.domElement
        canvas.addEventListener('webglcontextlost', (event) => {
          event.preventDefault()
          onLost()
        })
        canvas.addEventListener('webglcontextrestored', onRestored)
        // The demand loop draws nothing until asked: draw the first frame.
        invalidate()
        onReady()
      }}
    >
      <hemisphereLight args={[colors.ring, colors.background, LIGHT.hemisphere]} />
      <directionalLight position={[...LIGHT.keyPosition]} intensity={LIGHT.key} color="white" />

      <group rotation-x={PANEL_LEAN}>
        <Frame />
        <Cells glows={model.cells} halo={halo} reducedMotion={reducedMotion} />
        <JunctionBox glow={model.parts.junction_box} halo={halo} reducedMotion={reducedMotion} />
        <Wiring glow={model.parts.wiring} halo={halo} reducedMotion={reducedMotion} />
        <Controller glow={model.parts.controller} halo={halo} reducedMotion={reducedMotion} />
        {model.labels.map((label) => (
          <PanelLabel key={label.metric} label={label} overlay={overlay} />
        ))}
      </group>

      <ContactShadows
        position={[0, CONTACT_SHADOW.y, 0]}
        frames={1}
        opacity={CONTACT_SHADOW.opacity}
        scale={CONTACT_SHADOW.scale}
        blur={CONTACT_SHADOW.blur}
        far={CONTACT_SHADOW.far}
      />

      <CameraRig
        focusPart={focusPart}
        focusSeq={focusSeq}
        command={command}
        reducedMotion={reducedMotion}
        onTouch={onTouch}
      />
      {onFrame !== undefined && <FrameCounter onFrame={onFrame} />}
    </Canvas>
  )
}

type Controls = ComponentRef<typeof OrbitControls>

type Tween = { readonly from: View; readonly to: View; readonly start: number }

const EASE_CAMERA = cubicBezier(easings.standard)

const toVec3 = (v: { readonly x: number; readonly y: number; readonly z: number }): Vec3 => [
  v.x,
  v.y,
  v.z,
]

/**
 * The orbit controls and the camera moves (spec 0007, AC-5 and AC-6). A move
 * starts from where the camera is now, swings around the target over
 * `durations.slow2`, and stops the moment you touch the controls.
 */
function CameraRig({
  focusPart,
  focusSeq,
  command,
  reducedMotion,
  onTouch,
}: {
  readonly focusPart: PanelPart | null
  readonly focusSeq: number
  readonly command: CameraCommand | null
  readonly reducedMotion: boolean
  readonly onTouch: () => void
}) {
  const controls = useRef<Controls>(null)
  const camera = useThree((state) => state.camera)
  const invalidate = useThree((state) => state.invalidate)
  const tween = useRef<Tween | null>(null)

  const currentView = (ctrl: Controls): View => ({
    position: toVec3(camera.position),
    target: toVec3(ctrl.target),
  })

  const apply = (ctrl: Controls, view: View) => {
    camera.position.set(...view.position)
    ctrl.target.set(...view.target)
  }

  const moveTo = useEffectEvent((to: (from: View) => View) => {
    const ctrl = controls.current
    if (ctrl === null) return
    const from = currentView(ctrl)
    if (reducedMotion) {
      tween.current = null
      apply(ctrl, to(from))
      ctrl.update()
    } else {
      tween.current = { from, to: to(from), start: performance.now() }
    }
    invalidate()
  })

  // A focus request (chip, "Show on 3D panel", auto focus, the first focus).
  // Only a new request moves the camera; a focus change alone does not, so the
  // part is read through an effect event.
  const moveToFocus = useEffectEvent(() =>
    moveTo(() => (focusPart === null ? HOME_VIEW : viewFor(focusPart))),
  )
  useEffect(() => {
    if (focusSeq > 0) moveToFocus()
  }, [focusSeq])

  // A rotate or reset button. A press made before this scene mounted (a
  // remount after a lost context) is not replayed.
  const handledCommand = useRef(command?.seq ?? 0)
  useEffect(() => {
    if (command === null || command.seq <= handledCommand.current) return
    handledCommand.current = command.seq
    moveTo((from) => (command.kind === 'home' ? HOME_VIEW : rotateView(from, command.deltaRad)))
  }, [command])

  useFrame(() => {
    const active = tween.current
    const ctrl = controls.current
    if (active === null || ctrl === null) return
    const t = Math.min(1, (performance.now() - active.start) / durations.slow2)
    apply(ctrl, lerpView(active.from, active.to, EASE_CAMERA(t)))
    if (t < 1) {
      invalidate()
    } else {
      tween.current = null
      ctrl.update()
    }
  })

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping={!reducedMotion}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      minPolarAngle={MIN_POLAR}
      maxPolarAngle={MAX_POLAR}
      onStart={() => {
        tween.current = null
        onTouch()
      }}
    />
  )
}

/**
 * One live number pinned to its part (spec 0007, AC-4): the Live tile's
 * value, state and severity, in a chip that keeps its size at any zoom.
 */
function PanelLabel({
  label,
  overlay,
}: {
  readonly label: LabelView
  readonly overlay: RefObject<HTMLDivElement | null>
}) {
  const { t, i18n } = useTranslation()
  const Icon = metricIcons[label.metric]
  const tone = label.state === 'fault' ? (label.severity ?? 'critical') : null
  const stale = label.state === 'stale'
  return (
    <Html
      position={[...label.anchor]}
      center
      // drei types the portal as a non null ref; the overlay exists before the Canvas.
      portal={overlay as RefObject<HTMLElement>}
      zIndexRange={[10, 0]}
    >
      <div
        data-slot="panel-label"
        data-state={label.state}
        className={cn(
          'flex flex-col items-center rounded-chip bg-card px-2.5 py-1 whitespace-nowrap select-none',
          tone === 'critical' && 'bg-critical shadow-glow-critical',
          tone === 'warning' && 'bg-warning shadow-glow-warning',
        )}
      >
        <span
          className={cn(
            'flex items-center gap-1.5 text-small',
            tone === 'critical' && 'text-critical-value',
            tone === 'warning' && 'text-warning-foreground',
            stale && 'text-subtle',
          )}
        >
          <Icon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="sr-only">{t(`metrics.${label.metric}`)}</span>
          <bdi dir="ltr" className="font-medium tabular-nums">
            {label.value === null ? '-' : formatValue(label.value, label.unit, currentLocale())}
          </bdi>
        </span>
        {stale && label.staleAt !== undefined && (
          <span dir={i18n.dir()} className="text-micro text-subtle">
            <Trans
              i18nKey="tile.at"
              values={{ time: formatClock(label.staleAt, true) }}
              components={bidiComponents}
            />
          </span>
        )}
      </div>
    </Html>
  )
}

/** Dev only (`/panel?debug`): counts drawn frames, so you can see the scene idle. */
function FrameCounter({ onFrame }: { readonly onFrame: (count: number) => void }) {
  const count = useRef(0)
  useFrame(() => {
    count.current += 1
    onFrame(count.current)
  })
  return null
}
