import { ClipboardCheck, IdCard } from 'lucide-react'
import { useState } from 'react'
import type { RenewalKind, RenewalView } from '../shared/api'
import { Button } from '@/components/ui/button'
import { formatExpiration, RENEWAL_LABELS, statusLabel } from './format'
import { RenewalForm } from './RenewalForm'
import { ResponsiveDrawer } from './ResponsiveDrawer'
import { StatusChip } from './StatusChip'
import { useDrawer } from './useDrawer'

const ICONS = { registration: IdCard, inspection: ClipboardCheck }

interface RenewalsProps {
  renewals: RenewalView[]
  vehicle: { id: number; name: string }
  onChanged: () => void
}

/** Registration and inspection expirations, each with its status and a drawer to renew it. */
export function Renewals({ renewals, vehicle, onChanged }: RenewalsProps) {
  const drawer = useDrawer<{ kind: RenewalKind; opener: HTMLElement }>()
  const [saving, setSaving] = useState(false)
  // Looked up on each render so the drawer's list follows a delete.
  const shown = renewals.find((r) => r.kind === drawer.value?.kind)

  return (
    <section className="mt-8" aria-labelledby="renewals">
      <h2 id="renewals" className="mb-3 text-lg font-bold">
        Renewals
      </h2>
      <ul className="divide-y divide-line rounded-lg border border-line bg-card shadow-card">
        {renewals.map(({ kind, status, current }) => {
          const Icon = ICONS[kind]
          return (
            <li key={kind} className="flex items-center gap-3 px-4 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-surface-2 text-ink-2">
                <Icon className="size-[18px]" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="font-bold">{RENEWAL_LABELS[kind]}</h3>
                  <StatusChip status={status} className="px-2 py-1 text-[10px]">
                    {statusLabel(status, false)}
                  </StatusChip>
                </div>
                {current && (
                  <p className="text-[13px] text-ink-3">
                    {status === 'overdue' ? 'Expired' : 'Expires'} {formatExpiration(kind, current.expiresOn)}
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(event) => drawer.show({ kind, opener: event.currentTarget })}
                aria-label={current ? `Renew ${kind}` : `Set date for ${kind}`}
              >
                {current ? 'Renew' : 'Set date'}
              </Button>
            </li>
          )
        })}
      </ul>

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
