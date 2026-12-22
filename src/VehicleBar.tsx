import { History, ListChecks, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AddSheet, type AddMenuProps } from './AddMenu'
import { Link } from './Link'

function Tab({ href, icon: Icon, label, current }: { href: string; icon: LucideIcon; label: string; current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'grid justify-items-center gap-1 rounded-md p-1 text-[11px] leading-none font-semibold focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
        current ? 'text-ink' : 'text-ink-3',
      )}
    >
      <span className={cn('grid h-[30px] w-[52px] place-items-center rounded-full', current && 'bg-brand-soft text-brand-text')}>
        <Icon className="size-[22px]" aria-hidden />
      </span>
      {label}
    </Link>
  )
}

/** Phone-only bottom bar for a vehicle's schedule and service history pages. */
export function VehicleBar({ current, ...menu }: AddMenuProps & { current: 'schedule' | 'history' }) {
  const base = `/vehicles/${menu.vehicle.id}`
  return (
    <nav
      data-vehicle-bar
      aria-label={menu.vehicle.name}
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-[1fr_auto_1fr] items-center border-t border-line-strong bg-surface px-3 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] sm:hidden"
    >
      <Tab href={base} icon={ListChecks} label="Schedule" current={current === 'schedule'} />
      <AddSheet {...menu} />
      <Tab href={`${base}/services`} icon={History} label="History" current={current === 'history'} />
    </nav>
  )
}
