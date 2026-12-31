import type { ItemStatus, RenewalView, ServiceRecordsResponse, VehicleDetailResponse } from '../../shared/api'
import { formatCents } from '../../shared/money'
import { barFraction, dueServices, gridEntries, type GridEntry } from '../../shared/scheduleView'
import { describeMileage, formatDate, formatExpiration, formatPoint, RENEWAL_LABELS, statusLabel } from '../../src/format'
import { recordCost, recordServices } from '../../src/history'
import type { Problem } from './client'
import type { Car } from './load'
import { describeEntry, describeQuiet, describeRenewal, withStatus } from './wording'

const RECENT_RECORDS = 5

export interface Links {
  /** Full address of a page in the app. */
  app: (path: string) => string
  /** Opens the vehicle's note; null when none is set or it doesn't exist. */
  note: (vehicleId: number) => ((event: MouseEvent) => void) | null
}

const READ_TIME = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const PROBLEM_TEXT: Record<Problem, string> = {
  offline: "Can't reach car-tracker.",
  server: 'car-tracker had a problem.',
  rejected: 'car-tracker rejected the token. Check it in Settings, Car Tracker.',
}

function status(parent: HTMLElement, value: ItemStatus, text: string) {
  parent.createSpan({ cls: `car-tracker-status is-${value}`, text })
}

function appLink(parent: HTMLElement, links: Links, path: string, text: string) {
  parent.createEl('a', { text, href: links.app(path), attr: { target: '_blank', rel: 'noopener' } })
}

function vehicleLink(parent: HTMLElement, links: Links, { id, name }: { id: number; name: string }) {
  const openNote = links.note(id)
  if (!openNote) {
    appLink(parent, links, `/vehicles/${id}`, name)
    return
  }
  parent.createEl('a', { text: name, href: '#' }).addEventListener('click', (event) => {
    event.preventDefault()
    openNote(event)
  })
}

function table(parent: HTMLElement, headings: string[]): HTMLElement {
  const element = parent.createEl('table')
  const row = element.createEl('thead').createEl('tr')
  for (const text of headings) row.createEl('th', { text, attr: { scope: 'col' } })
  return element.createEl('tbody')
}

function entriesOf({ items, dueItems, vehicle, today }: VehicleDetailResponse): GridEntry[] {
  return gridEntries(items, dueItems, vehicle.mileage?.estimate ?? null, today)
}

function renderAttention(cell: HTMLElement, detail: VehicleDetailResponse) {
  const due = [
    ...dueServices(entriesOf(detail)).map((s) => ({
      name: s.serviceName,
      status: s.status,
      text: withStatus(s.status, s.detail),
    })),
    ...detail.renewals
      .filter((r) => r.status === 'soon' || r.status === 'overdue')
      .map((r) => ({ name: RENEWAL_LABELS[r.kind], status: r.status, text: describeRenewal(r) })),
  ]
  if (due.length === 0) cell.setText(describeQuiet(detail))
  for (const item of due) {
    const line = cell.createDiv({ cls: 'car-tracker-line' })
    line.createDiv({ text: item.name })
    status(line, item.status, item.text)
  }
}

function renderDate(cell: HTMLElement, { kind, status: value, current }: RenewalView) {
  if (current) cell.createDiv({ text: formatExpiration(kind, current.expiresOn) })
  status(cell, value, statusLabel(value, false))
}

export function renderTable(parent: HTMLElement, cars: Car[], links: Links) {
  const cells = table(parent, ['Car', 'Miles', 'Needs attention'])
  for (const { detail } of cars) {
    const row = cells.createEl('tr')
    vehicleLink(row.createEl('td'), links, detail.vehicle)
    row.createEl('td', { text: describeMileage(detail.vehicle.mileage).headline.replace(/ mi$/, '') })
    renderAttention(row.createEl('td'), detail)
  }

  parent.createEl('h4', { text: 'Renewals' })
  const dates = table(parent, ['Car', RENEWAL_LABELS.registration, RENEWAL_LABELS.inspection])
  for (const { detail } of cars) {
    const row = dates.createEl('tr')
    vehicleLink(row.createEl('td'), links, detail.vehicle)
    for (const renewal of detail.renewals) renderDate(row.createEl('td'), renewal)
  }
}

function renderService(list: HTMLElement, entry: GridEntry) {
  const row = list.createEl('li')
  row.createDiv({ cls: 'car-tracker-name', text: entry.item.serviceName })
  status(row, entry.item.status, describeEntry(entry))
  const minder = entry.kind === 'minder' ? entry.item.since : entry.item.minderSince
  if (minder) row.createDiv({ cls: 'car-tracker-dim', text: `Code logged ${formatDate(minder.date)}` })
  if (entry.kind === 'minder') return

  const { item, countdown } = entry
  const last = formatPoint(item.lastDoneDate, item.lastDoneOdometer, 'at', item.lastDoneOdometerEstimated)
  const due = formatPoint(item.nextDueDate, item.nextDueMiles, 'or', item.lastDoneOdometerEstimated)
  if (last) row.createDiv({ cls: 'car-tracker-dim', text: `Last ${last}` })
  if (due) row.createDiv({ cls: 'car-tracker-dim', text: `Due ${due}` })
  if (countdown) {
    const bar = row.createDiv({ cls: `car-tracker-bar is-${item.status}`, attr: { 'aria-hidden': 'true' } })
    bar.createDiv().style.width = `${Math.round(barFraction(countdown) * 100)}%`
  }
}

function renderHistory(parent: HTMLElement, { records }: ServiceRecordsResponse, vehicleId: number, links: Links) {
  parent.createEl('h4', { text: 'Recent service' })
  if (records.length === 0) {
    parent.createDiv({ cls: 'car-tracker-dim', text: 'No service records yet' })
    return
  }
  const rows = table(parent, ['Date', 'Work', 'Total'])
  for (const record of records.slice(0, RECENT_RECORDS)) {
    const row = rows.createEl('tr')
    const path = `/vehicles/${vehicleId}/services?record=${record.id}`
    appLink(row.createEl('td', { cls: 'car-tracker-date' }), links, path, formatDate(record.date))
    const services = recordServices(record)
    const work = services.length ? services : record.items.map((i) => i.description)
    row.createEl('td', { cls: 'car-tracker-work', text: work.join(', ') })
    const cost = recordCost(record)
    row.createEl('td', { text: cost === null ? 'Not recorded' : formatCents(cost) })
  }
}

export function renderCar(parent: HTMLElement, { detail, history }: Car, links: Links) {
  const { vehicle, renewals } = detail
  const mileage = describeMileage(vehicle.mileage)
  parent.createDiv({ cls: 'car-tracker-mileage', text: mileage.headline })
  if (mileage.source) parent.createDiv({ cls: 'car-tracker-dim', text: mileage.source })

  const { overdue = 0, soon = 0 } = vehicle.attention ?? {}
  const counts = [overdue && `${overdue} overdue`, soon && `${soon} due soon`].filter(Boolean).join(', ')
  parent.createDiv({ cls: 'car-tracker-dim', text: counts || describeQuiet(detail) })

  const services = parent.createEl('ul', { cls: 'car-tracker-list' })
  for (const entry of entriesOf(detail)) renderService(services, entry)

  parent.createEl('h4', { text: 'Renewals' })
  const dates = parent.createEl('ul', { cls: 'car-tracker-list' })
  for (const renewal of renewals) {
    const row = dates.createEl('li')
    row.createDiv({ cls: 'car-tracker-name', text: RENEWAL_LABELS[renewal.kind] })
    status(row, renewal.status, describeRenewal(renewal))
  }
  if (history) renderHistory(parent, history, vehicle.id, links)
}

/** Links into the app: the car's own pages in the car view, else only Add receipt. */
export function renderAppLinks(parent: HTMLElement, vehicleId: number | null, links: Links) {
  const row = parent.createDiv({ cls: 'car-tracker-links' })
  if (vehicleId === null) {
    appLink(row, links, '/receipts/new', 'Add receipt in app')
    return
  }
  appLink(row, links, `/vehicles/${vehicleId}/services`, 'All service history')
  appLink(row, links, `/vehicles/${vehicleId}`, 'Open in app')
  appLink(row, links, `/receipts/new?vehicle=${vehicleId}`, 'Add receipt in app')
}

function button(parent: HTMLElement, text: string, onClick: () => void): HTMLButtonElement {
  const element = parent.createEl('button', { text, attr: { type: 'button' } })
  element.addEventListener('click', onClick)
  return element
}

/** When the data is from, with Refresh. `onRefresh` is null while fresh data is loading. */
export function renderFreshness(
  parent: HTMLElement,
  readAt: number,
  problem: Problem | null,
  onRefresh: (() => void) | null,
) {
  const row = parent.createDiv({ cls: 'car-tracker-links' })
  const time = READ_TIME.format(readAt)
  if (!onRefresh) {
    row.createSpan({ cls: 'car-tracker-dim', text: `As of ${time}. Updating` })
    return
  }
  const why = problem === null || problem === 'rejected' ? '' : `${PROBLEM_TEXT[problem]} `
  row.createSpan({ cls: 'car-tracker-dim', text: problem ? `${why}As of ${time}` : `Updated ${time}` })
  button(row, 'Refresh', onRefresh)
}

/** Shown above a saved copy, because a rejected token needs fixing and won't clear by itself. */
export function renderRejected(parent: HTMLElement) {
  parent.createDiv({ cls: 'car-tracker-message', text: `${PROBLEM_TEXT.rejected} Showing the saved copy.` })
}

export function renderMessage(parent: HTMLElement, text: string, onRetry: (() => void) | null) {
  const box = parent.createDiv({ cls: 'car-tracker-message' })
  box.createDiv({ text })
  if (onRetry) button(box, 'Try again', onRetry)
}

export function renderNothingSaved(parent: HTMLElement, problem: Problem, onRetry: () => void) {
  renderMessage(parent, `${PROBLEM_TEXT[problem]} Nothing is saved on this device yet.`, onRetry)
}
