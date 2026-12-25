import type { ItemStatus } from '../shared/api'

/** Text color for time or miles left; quiet unless something needs attention. */
export const DUE_TEXT: Record<ItemStatus, string> = {
  overdue: 'font-semibold text-overdue',
  soon: 'font-semibold text-soon',
  ok: 'text-ink-3',
  unknown: 'text-ink-3',
}
