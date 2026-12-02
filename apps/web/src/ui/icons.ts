// Every icon the UI uses, in one map (spec 0004, Icons). All from lucide-react,
// always rendered with aria-hidden: a word sits next to each one.
import {
  Activity,
  ArrowRight,
  Box,
  CircleCheck,
  FlaskConical,
  History,
  LoaderCircle,
  Moon,
  OctagonAlert,
  Sun,
  TriangleAlert,
  WifiOff,
  X,
} from 'lucide-react'

export const icons = {
  connecting: LoaderCircle,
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
  logo: Sun,
  close: X,
} as const
