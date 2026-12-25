import { dueServices, type GridEntry } from '../shared/scheduleView'
import { DUE_TEXT } from './statusText'

const MAX_ROWS = 3

/** The most urgent services that are due soon or overdue, or one line when there are none. */
export function DueServices({ entries, scheduleId }: { entries: GridEntry[]; scheduleId: string }) {
  const due = dueServices(entries)
  const more = due.length - MAX_ROWS
  const untracked = entries.length > 0 && entries.every((entry) => entry.item.status === 'unknown')

  return (
    <section aria-label="Needs attention" className="mt-3 border-t border-line pt-2">
      {due.length === 0 ? (
        <p className="py-1 text-ink-3">
          {untracked ? "Add last done dates and mileage to see what's due" : 'No services due soon'}
        </p>
      ) : (
        <>
          <ul>
            {due.slice(0, MAX_ROWS).map(({ serviceName, status, detail }) => (
              <li key={serviceName} className="flex min-h-8 items-center justify-between gap-3">
                <span>{serviceName}</span>
                <span className={`shrink-0 text-right ${DUE_TEXT[status]}`}>{detail}</span>
              </li>
            ))}
          </ul>
          {more > 0 && (
            <a
              href={`#${scheduleId}`}
              aria-label={`${more} more in the schedule`}
              className="inline-flex min-h-8 items-center font-semibold text-brand-text hover:underline"
            >
              +{more} more
            </a>
          )}
        </>
      )}
    </section>
  )
}
