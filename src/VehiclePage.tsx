import type { VehicleDetailResponse } from '../shared/api'
import { gridEntries } from '../shared/scheduleView'
import type { AddMenuProps } from './AddMenu'
import { DueServices } from './DueServices'
import { OtherMaintenance } from './OtherMaintenance'
import { PageShell } from './PageShell'
import { Renewals } from './Renewals'
import { ServiceCard } from './ServiceCard'
import { useDrawer } from './useDrawer'
import { VehicleBar } from './VehicleBar'
import { VehicleDrawers, type VehicleDrawer } from './VehicleDrawers'
import { VehicleHero } from './VehicleHero'

function VehicleContent({ data, onChanged }: { data: VehicleDetailResponse; onChanged: () => void }) {
  const drawer = useDrawer<VehicleDrawer>()
  const openDrawer: AddMenuProps['onChoose'] = (kind, returnFocus) => drawer.show({ kind, returnFocus })
  const { vehicle } = data
  const entries = gridEntries(data.items, data.dueItems, vehicle.mileage?.estimate ?? null, data.today)
  const isMinder = vehicle.scheduleModel === 'minder'
  const mileageLine = vehicle.mileage
    ? `Estimated now: ${vehicle.mileage.estimate.toLocaleString('en-US')} mi`
    : 'No mileage logged yet'

  return (
    <>
      <VehicleHero vehicle={vehicle} onChoose={openDrawer}>
        <Renewals renewals={data.renewals} vehicle={vehicle} today={data.today} onChanged={onChanged} />
        <DueServices entries={entries} scheduleId="schedule" />
      </VehicleHero>

      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="schedule" className="scroll-mt-4 text-lg font-bold">
          Schedule
        </h2>
        {entries.length > 1 && <span className="text-[13px] text-ink-3">Most urgent first</span>}
      </div>
      {entries.length === 0 ? (
        <p className="text-ink-3">
          {isMinder
            ? 'Nothing due. Log a code when the car shows one.'
            : 'No interval schedule for this vehicle.'}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {entries.map((entry) => (
            <ServiceCard
              key={entry.kind === 'item' ? `item-${entry.item.id}` : `minder-${entry.item.serviceName}`}
              entry={entry}
              vehicleId={vehicle.id}
              today={data.today}
              onEditLastDone={() => {
                if (entry.kind === 'item') drawer.show({ kind: 'lastDone', item: entry.item })
              }}
            />
          ))}
        </ul>
      )}

      <OtherMaintenance
        items={data.otherMaintenance}
        vehicleId={vehicle.id}
        mileage={vehicle.mileage}
        today={data.today}
      />

      <VehicleBar vehicle={vehicle} current="schedule" onChoose={openDrawer} />
      <VehicleDrawers
        vehicle={vehicle}
        today={data.today}
        mileageLine={mileageLine}
        drawer={drawer.value}
        open={drawer.open}
        onOpenChange={drawer.setOpen}
        onChanged={onChanged}
      />
    </>
  )
}

export function VehiclePage({ id }: { id: number }) {
  return (
    <PageShell<VehicleDetailResponse>
      url={`/api/vehicles/${id}`}
      loadingText="Loading schedule..."
      errorText="Couldn't load this vehicle."
    >
      {(data, refresh) => <VehicleContent data={data} onChanged={refresh} />}
    </PageShell>
  )
}
