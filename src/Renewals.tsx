import { ClipboardCheck, IdCard } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import type { ItemStatus, RenewalKind, RenewalView } from '../shared/api'
import { renewalUsed } from '../shared/renewals'
import { daysBetween } from '../shared/schedule'
import { describeCountdown } from '../shared/scheduleView'
import { formatExpiration, RENEWAL_LABELS } from './format'
import { RenewalForm } from './RenewalForm'
import { ResponsiveDrawer } from './ResponsiveDrawer'
import { DUE_TEXT } from './statusText'
import { useDrawer } from './useDrawer'

const ICONS = { registration: IdCard, inspection: ClipboardCheck }

const RING_TINT: Record<ItemStatus, string> = {
  overdue: 'text-overdue',
  soon: 'text-soon-bar',
  ok: 'text-ok',
  unknown: 'text-transparent',
}

function timeLeft(expiresOn: string, today: string): string {
  const { value, unit } = describeCountdown({ kind: 'days', remaining: daysBetween(today, expiresOn) })
  return `${value} ${unit}`
}

/** The renewal's icon in a ring that fills as its expiration nears. Decorative: the text says the same. */
function Ring({ renewal, today }: { renewal: RenewalView; today: string }) {
  const { kind, status, current } = renewal
  const Icon = ICONS[kind]
  const used = current ? renewalUsed(current.expiresOn, today) : 0
  return (
    <span className="relative grid size-10 shrink-0 place-items-center text-ink-2 max-[359px]:size-8" aria-hidden>
      <svg viewBox="0 0 40 40" fill="none" strokeWidth={3} className="absolute inset-0 size-full -rotate-90">
        <circle cx={20} cy={20} r={18} className="stroke-line-strong" />
        {used > 0 && (
          <circle
            cx={20}
            cy={20}
            r={18}
            pathLength={100}
            strokeDasharray={`${used * 100} 100`}
            stroke="currentColor"
            className={RING_TINT[status]}
          />
        )}
      </svg>
      <Icon className="size-[17px]" />
    </span>
  )
}

interface RenewalsProps {
  renewals: RenewalView[]
  vehicle: { id: number; name: string }
  today: string
  onChanged: () => void
}

/** Registration and inspection side by side; each opens a drawer to set or renew its date. */
export function Renewals({ renewals, vehicle, today, onChanged }: RenewalsProps) {
  const drawer = useDrawer<{ kind: RenewalKind; opener: HTMLElement }>()
  const [saving, setSaving] = useState(false)
  // Looked up on each render so the drawer's list follows a delete.
  const shown = renewals.find((r) => r.kind === drawer.value?.kind)

  return (
    <section aria-label="Renewals">
      <div className="grid grid-cols-2 divide-x divide-line-strong max-[359px]:grid-cols-[max-content_1fr]">
        {renewals.map((renewal) => {
          const { kind, status, current } = renewal
          const date = current && formatExpiration(kind, current.expiresOn)
          const left = current && timeLeft(current.expiresOn, today)
          return (
            <div key={kind} className="first:pr-2 not-first:pl-3">
              <button
                type="button"
                onClick={(event) => drawer.show({ kind, opener: event.currentTarget })}
                aria-label={current ? `Renew ${kind}, ${date}, ${left}` : `Set date for ${kind}`}
                className="flex w-full items-center gap-2.5 rounded-md py-0.5 max-[359px]:gap-2 text-left hover:bg-surface-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Ring renewal={renewal} today={today} />
                <span className="min-w-0">
                  <span className="block text-xs text-ink-3">{RENEWAL_LABELS[kind]}</span>
                  {current ? (
                    <>
                      <span className="block font-semibold">{date}</span>
                      <span className={cn('block text-[13px]', DUE_TEXT[status])}>{left}</span>
                    </>
                  ) : (
                    <span className="block font-semibold text-brand-text">Set date</span>
                  )}
                </span>
              </button>
            </div>
          )
        })}
      </div>

      {shown && (
        <ResponsiveDrawer
          open={drawer.open}
          onOpenChange={drawer.setOpen}
          busy={saving}
          title={shown.current ? `Renew ${shown.kind}` : `Set ${shown.kind} date`}
          subtitle={vehicle.name}
          icon={ICONS[shown.kind]}
          returnFocus={drawer.value?.opener}
        >
          <RenewalForm
            key={shown.kind}
            renewal={shown}
            vehicleId={vehicle.id}
            onSavingChange={setSaving}
            onSaved={() => {
              drawer.close()
              onChanged()
            }}
            onCancel={drawer.close}
            onDeleted={onChanged}
          />
        </ResponsiveDrawer>
      )}
    </section>
  )
}
