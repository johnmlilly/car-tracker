import { ListFilter, Pencil, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import type { ServiceRecordView, ServiceRecordsResponse } from '../shared/api'
import { formatCents } from '../shared/money'
import { AddDropdown, type AddMenuProps } from './AddMenu'
import { centsToInput, formatDate } from './format'
import {
  editButtonId,
  filterRecords,
  groupByYear,
  HISTORY_COLUMNS,
  historyStats,
  NO_FILTER,
  recordCost,
  SERVICE_GROUPS,
  type HistoryFilter,
} from './history'
import { HistoryRow } from './HistoryRow'
import { PageShell } from './PageShell'
import { ReceiptViewer } from './ReceiptViewer'
import { ResponsiveDrawer } from './ResponsiveDrawer'
import { recordParam } from './route'
import { ServiceForm, type ServiceFormValues } from './ServiceForm'
import { useDrawer } from './useDrawer'
import { VehicleBar } from './VehicleBar'
import { VehicleDrawers, type VehicleDrawer } from './VehicleDrawers'

function Stats({ records }: { records: ServiceRecordView[] }) {
  const stats = historyStats(records)
  const items: [string, string][] = [
    ['Services', String(stats.services)],
    ['Spent', formatCents(stats.spentCents)],
    ['Last service', stats.lastDate ? formatDate(stats.lastDate) : '-'],
    ['Receipts', `${stats.receipts} of ${stats.services}`],
  ]
  return (
    <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[10px] leading-none font-bold tracking-[0.12em] text-ink-3 uppercase">{k}</dt>
          <dd className="mt-1 text-lg font-bold">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const ALL_GROUPS = 'all'

function FilterMenu({ filter, onChange }: { filter: HistoryFilter; onChange: (f: HistoryFilter) => void }) {
  const itemClass = 'py-2.5'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="h-11 shrink-0 rounded-full">
          <ListFilter aria-hidden />
          Filter
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 p-1.5">
        <DropdownMenuRadioGroup
          aria-label="Service type"
          value={filter.group ?? ALL_GROUPS}
          onValueChange={(value) =>
            onChange({ ...filter, group: SERVICE_GROUPS.find((group) => group === value) ?? null })
          }
        >
          <DropdownMenuRadioItem value={ALL_GROUPS} className={itemClass}>
            All services
          </DropdownMenuRadioItem>
          {SERVICE_GROUPS.map((group) => (
            <DropdownMenuRadioItem key={group} value={group} className={itemClass}>
              {group}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={filter.hasReceipt}
          onCheckedChange={(hasReceipt) => onChange({ ...filter, hasReceipt })}
          className={itemClass}
        >
          Has receipt
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ActiveFilter({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <Button
      type="button"
      size="sm"
      onClick={onRemove}
      aria-label={`Remove filter: ${label}`}
      className="rounded-full"
    >
      {label}
      <X aria-hidden />
    </Button>
  )
}

function Filters({ filter, onChange }: { filter: HistoryFilter; onChange: (f: HistoryFilter) => void }) {
  return (
    <div role="group" aria-label="Filter services" className="mb-5 grid gap-2">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <Input
            type="search"
            value={filter.query}
            onChange={(e) => onChange({ ...filter, query: e.target.value })}
            placeholder="Search work, shop"
            aria-label="Search service history"
            className="rounded-full bg-surface pl-9"
          />
        </div>
        <FilterMenu filter={filter} onChange={onChange} />
      </div>
      {(filter.group || filter.hasReceipt) && (
        <div className="flex flex-wrap justify-end gap-2 sm:justify-start">
          {filter.group && (
            <ActiveFilter label={filter.group} onRemove={() => onChange({ ...filter, group: null })} />
          )}
          {filter.hasReceipt && (
            <ActiveFilter label="Has receipt" onRemove={() => onChange({ ...filter, hasReceipt: false })} />
          )}
        </div>
      )}
    </div>
  )
}

function Records({
  records,
  targetId,
  onClear,
  onEdit,
  onChanged,
}: {
  records: ServiceRecordView[]
  /** Record to open and scroll to when the list first appears. */
  targetId: number | null
  onClear: () => void
  onEdit: (record: ServiceRecordView) => void
  onChanged: () => void
}) {
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(targetId === null ? [] : [targetId]))
  const targetToggle = useRef<HTMLButtonElement>(null)
  const viewer = useDrawer<ServiceRecordView>()

  useEffect(() => {
    targetToggle.current?.closest('li')?.scrollIntoView({ block: 'start' })
    targetToggle.current?.focus({ preventScroll: true })
  }, [])

  if (records.length === 0) {
    return (
      <p className="px-3 py-8 text-center text-ink-3">
        No services match.{' '}
        <Button type="button" variant="link" onClick={onClear}>
          Clear filters
        </Button>
      </p>
    )
  }

  function toggle(id: number) {
    setExpanded((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  const shown = viewer.value
  return (
    <>
      {groupByYear(records).map((year) => (
        <section key={year.year} className="mb-8" aria-labelledby={`year-${year.year}`}>
          <div className="flex items-baseline justify-between border-b border-line-strong px-1 pb-2">
            <h2 id={`year-${year.year}`} className="text-[22px] font-bold">
              {year.year}
            </h2>
            <span className="text-[13px] text-ink-3">
              {year.records.length} {year.records.length === 1 ? 'service' : 'services'} ·{' '}
              {formatCents(year.totalCents)}
            </span>
          </div>
          <div
            aria-hidden
            className="hidden items-center gap-4 pt-3 pr-3 pb-2 text-[10px] leading-none font-bold tracking-[0.12em] text-ink-3 uppercase md:flex"
          >
            <div className={cn('grid flex-1 gap-4 px-3', HISTORY_COLUMNS)}>
              <span>Date</span>
              <span>Work done</span>
              <span>Shop</span>
              <span className="text-right">Miles</span>
              <span className="text-right">Cost</span>
            </div>
            <span className="w-[52px] text-right">Receipt</span>
          </div>
          <ul>
            {year.records.map((record) => (
              <HistoryRow
                key={record.id}
                record={record}
                expanded={expanded.has(record.id)}
                toggleRef={record.id === targetId ? targetToggle : undefined}
                onToggle={() => toggle(record.id)}
                onViewReceipt={() => viewer.show(record)}
                onEdit={() => onEdit(record)}
                onDeleted={onChanged}
              />
            ))}
          </ul>
        </section>
      ))}
      <ReceiptViewer
        receiptId={shown?.receipt?.id ?? null}
        caption={
          shown
            ? [formatDate(shown.date), shown.shop, recordCost(shown) !== null ? formatCents(recordCost(shown)!) : null]
                .filter(Boolean)
                .join(' · ')
            : ''
        }
        open={viewer.open}
        onOpenChange={viewer.setOpen}
      />
    </>
  )
}

const HEADING_ID = 'service-history-heading'

function formValues(record: ServiceRecordView): ServiceFormValues {
  return {
    date: record.date,
    odometer: record.odometer === null ? '' : String(record.odometer),
    shop: record.shop ?? '',
    total: centsToInput(record.totalCents),
    lines: record.items.map((item) => ({
      serviceId: item.serviceId === null ? '' : String(item.serviceId),
      description: item.description,
      amount: centsToInput(item.amountCents),
    })),
  }
}

function EditServiceDrawer({
  data,
  record,
  open,
  onOpenChange,
  onSaved,
}: {
  data: ServiceRecordsResponse
  record: ServiceRecordView | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Gets the vehicle's records as they stand after the edit. */
  onSaved: (data: ServiceRecordsResponse) => void
}) {
  const [saving, setSaving] = useState(false)
  if (!record) return null
  const close = () => onOpenChange(false)
  return (
    <ResponsiveDrawer
      open={open}
      onOpenChange={onOpenChange}
      busy={saving}
      // The edit can move the row, or drop it from a filtered list.
      returnFocus={() =>
        document.getElementById(editButtonId(record.id)) ?? document.getElementById(HEADING_ID)
      }
      title="Edit service"
      subtitle={`${data.vehicle.name} · ${formatDate(record.date)}`}
      icon={Pencil}
    >
      <ServiceForm<ServiceRecordsResponse>
        key={record.id}
        vehicleId={data.vehicle.id}
        today={data.today}
        services={data.services}
        initial={formValues(record)}
        submitUrl={`/api/service-records/${record.id}`}
        submitMethod="PUT"
        submitLabel="Save changes"
        resetOnSave={false}
        onSavingChange={setSaving}
        onSaved={(saved) => {
          close()
          onSaved(saved)
        }}
        onCancel={close}
      />
    </ResponsiveDrawer>
  )
}

function ServicesContent({
  data,
  targetId,
  onChange,
  onReplace,
}: {
  data: ServiceRecordsResponse
  targetId: number | null
  /** Refetch the page. */
  onChange: () => void
  /** Show newer data without a refetch. */
  onReplace: (data: ServiceRecordsResponse) => void
}) {
  const [filter, setFilter] = useState<HistoryFilter>(NO_FILTER)
  const drawer = useDrawer<VehicleDrawer>()
  const openDrawer: AddMenuProps['onChoose'] = (kind, returnFocus) => drawer.show({ kind, returnFocus })
  const editor = useDrawer<ServiceRecordView>()
  const { vehicle } = data

  return (
    <>
      <section className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id={HEADING_ID} tabIndex={-1} className="text-[26px] font-bold outline-none sm:text-[32px]">
            Service history
          </h1>
          <p className="mt-0.5 text-sm text-ink-3">{vehicle.name} · every service on record, newest first</p>
          {data.records.length > 0 && <Stats records={data.records} />}
        </div>
        <div className="hidden sm:block">
          <AddDropdown vehicle={vehicle} onChoose={openDrawer} align="end" />
        </div>
      </section>
      {data.records.length === 0 ? (
        <p className="text-ink-3">No services recorded yet.</p>
      ) : (
        <>
          <Filters filter={filter} onChange={setFilter} />
          <Records
            records={filterRecords(data.records, filter)}
            targetId={targetId}
            onClear={() => setFilter(NO_FILTER)}
            onEdit={editor.show}
            onChanged={onChange}
          />
        </>
      )}
      <VehicleBar vehicle={vehicle} current="history" onChoose={openDrawer} />
      <EditServiceDrawer
        data={data}
        record={editor.value}
        open={editor.open}
        onOpenChange={editor.setOpen}
        onSaved={onReplace}
      />
      <VehicleDrawers
        vehicle={vehicle}
        today={data.today}
        drawer={drawer.value}
        open={drawer.open}
        onOpenChange={drawer.setOpen}
        onChanged={onChange}
      />
    </>
  )
}

export function ServicesPage({ id }: { id: number }) {
  const [targetId] = useState(() => recordParam(window.location.search))
  return (
    <PageShell<ServiceRecordsResponse>
      url={`/api/vehicles/${id}/service-records`}
      loadingText="Loading service history..."
      errorText="Couldn't load service history."
      backHref={`/vehicles/${id}`}
      backLabel="Schedule"
    >
      {(data, refresh, replace) => (
        <ServicesContent data={data} targetId={targetId} onChange={refresh} onReplace={replace} />
      )}
    </PageShell>
  )
}
