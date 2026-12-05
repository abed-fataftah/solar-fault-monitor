// Every icon the UI uses, in one map (spec 0004, Icons). All from lucide-react,
// always rendered with aria-hidden: a word sits next to each one.
import {
  Activity,
  ArrowRight,
  Box,
  ChartLine,
  CircleCheck,
  FlaskConical,
  History,
  LocateFixed,
  LoaderCircle,
  Moon,
  OctagonAlert,
  PlugZap,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sun,
  SunDim,
  Thermometer,
  TriangleAlert,
  Waves,
  WifiOff,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { Metric } from './value-tile'

export const icons = {
  connecting: LoaderCircle,
  reconnecting: RefreshCw,
  offline: WifiOff,
  night: Moon,
  demo: FlaskConical,
  critical: OctagonAlert,
  warning: TriangleAlert,
  backToNormal: CircleCheck,
  showArrow: ArrowRight,
  live: Activity,
  panel: Box,
  history: History,
  charts: ChartLine,
  logo: Sun,
  close: X,
  rotateLeft: RotateCcw,
  rotateRight: RotateCw,
  resetView: LocateFixed,
} as const

/** One icon per live number, for the labels pinned on the 3D panel (spec 0007, AC-4). */
export const metricIcons: Readonly<Record<Metric, LucideIcon>> = {
  wattage: Zap,
  voltage: PlugZap,
  current: Waves,
  temperature: Thermometer,
  light: SunDim,
}
