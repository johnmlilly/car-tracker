import { createElement } from 'react'
import type { OtherMaintenanceView, Vehicle } from '../shared/api'
import { formatMilesSince, formatPoint, formatTimeSince } from './format'
import { Link } from './Link'
import { serviceIcon } from './serviceIcons'

interface OtherMaintenanceProps {
  items: OtherMaintenanceView[]
  vehicleId: number
  mileage: Vehicle['mileage']
  today: string
}

/** Services with no interval: when each was last done, linked to its record. */
export function OtherMaintenance({ items, vehicleId, mileage, today }: OtherMaintenanceProps) {
  return (
    <section className="mt-8" aria-labelledby="other-maintenance">
      <h2 id="other-maintenance" className="mb-3 text-lg font-bold">
        Other maintenance
      </h2>
      <ul className="divide-y divide-line rounded-lg border border-line bg-card shadow-card">
        {items.map(({ serviceId, serviceName, lastDone }) => {
          const point = lastDone && formatPoint(lastDone.date, lastDone.odometer, 'at')
          const miles = lastDone && formatMilesSince(lastDone.odometer, mileage)
          return (
            <li key={serviceId} className="flex items-center gap-3 px-4 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-surface-2 text-ink-2">
                {createElement(serviceIcon(serviceName), { className: 'size-[18px]', 'aria-hidden': true })}
              </span>
              <div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
                <h3 className="font-bold">{serviceName}</h3>
                {lastDone ? (
                  <div className="text-[13px] sm:text-right">
                    <Link
                      href={`/vehicles/${vehicleId}/services?record=${lastDone.recordId}`}
                      aria-label={`${point}, view ${serviceName} record`}
                      className="font-semibold text-brand-text hover:underline"
                    >
                      {point}
                    </Link>
                    <p className="text-ink-3">
                      {formatTimeSince(lastDone.date, today)}
                      {miles && ` · ${miles} since`}
                    </p>
                  </div>
                ) : (
                  <p className="text-[13px] text-ink-3">No record yet</p>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
