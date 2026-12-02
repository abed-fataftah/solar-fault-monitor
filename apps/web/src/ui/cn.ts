import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Our type roles are `text-*` utilities too; without this, tailwind-merge
// would read `text-display` as a colour and drop it next to `text-foreground`.
const TYPE_ROLES = [
  'display',
  'title',
  'value',
  'card-title',
  'body',
  'label',
  'small',
  'micro',
  'wordmark',
]

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: TYPE_ROLES }],
      shadow: [{ shadow: ['glow-critical', 'glow-warning'] }],
    },
  },
})

/** Joins class names and resolves Tailwind conflicts (shadcn's `cn`). */
export const cn = (...inputs: readonly ClassValue[]): string => twMerge(clsx(inputs))
