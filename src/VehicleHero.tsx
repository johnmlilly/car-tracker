import { ChevronRight, Pencil } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Vehicle } from '../shared/api'
import { AddDropdown, type AddMenuProps } from './AddMenu'
import { describeMileage } from './format'
import { Link } from './Link'
import { VehiclePhoto } from './VehiclePhoto'

function Mileage({ mileage, onLog }: { mileage: Vehicle['mileage']; onLog: (opener: HTMLElement) => void }) {
  const { headline, source } = describeMileage(mileage)
  return (
    <>
      <button
        type="button"
        onClick={(event) => onLog(event.currentTarget)}
        aria-label={`${headline}, log odometer`}
        className="-mx-2 inline-flex min-h-10 items-center gap-2 rounded-md px-2 text-left hover:bg-surface-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {mileage ? (
          <span className="text-2xl leading-none font-bold tracking-tight sm:text-[28px]">
            {headline.replace(/ mi$/, '')} <span className="text-sm font-semibold tracking-normal text-ink-3">mi</span>
          </span>
        ) : (
          <span className="font-bold text-ink-3">{headline}</span>
        )}
        <Pencil className="size-3.5 shrink-0 text-ink-3" aria-hidden />
      </button>
      {source && <p className="text-xs text-ink-3 sm:text-[13px]">{source}</p>}
    </>
  )
}

interface VehicleHeroProps {
  vehicle: Vehicle
  onChoose: AddMenuProps['onChoose']
  /** What's due: below the photo and name, or beside them on wide screens. */
  children: ReactNode
}

/** Vehicle page header: photo, name, mileage, wide-screen actions, and what's due. */
export function VehicleHero({ vehicle, onChoose, children }: VehicleHeroProps) {
  return (
    <section className="mb-6 grid grid-cols-[104px_minmax(0,1fr)] items-center gap-3.5 sm:mb-8 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-6 lg:grid-cols-[220px_minmax(0,1fr)_340px] lg:items-start">
      <VehiclePhoto name={vehicle.name} className="aspect-[4/3] rounded-md border border-line sm:rounded-lg" />
      <div>
        <h1 className="text-xl leading-tight font-bold sm:text-[32px]">{vehicle.name}</h1>
        <Mileage mileage={vehicle.mileage} onLog={(opener) => onChoose('odometer', opener)} />
        <div className="mt-3.5 hidden items-center gap-4 sm:flex">
          <AddDropdown vehicle={vehicle} onChoose={onChoose} />
          <Link
            href={`/vehicles/${vehicle.id}/services`}
            className="inline-flex items-center text-sm font-semibold text-brand-text hover:underline"
          >
            Service history
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
      <div className="col-span-full text-sm lg:col-span-1">{children}</div>
    </section>
  )
}
