import { Check, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ServiceRecordInput } from '../shared/api'
import { formatCents, parseDollarsToCents } from '../shared/money'
import { submitJson } from './api'
import { FieldError, FieldNote, FormActions, NativeSelect, PageActionBar } from './FormBits'
import { reviewNotes, type ReviewValues } from './reviewChecks'

interface Line {
  key: number
  /** '' means "Other (not tracked)". */
  serviceId: string
  description: string
  amount: string
  /** Read from a receipt without a matching service. */
  readUnmatched: boolean
}

export type Fields = Record<string, string | undefined>

/** Starting values for the form, as the user would type them. */
export type ServiceFormValues = ReviewValues

/** Current values, as typed. */
export interface NoticeValues {
  date: string
  total: string
  amounts: string[]
}

export interface ExtraFieldHelpers {
  fieldErrors: Fields
  /** Element id for a field's error message (use it for the message and aria-describedby). */
  errorId: (key: string) => string
  /** Call when the user edits an extra field, to clear its error. */
  clearError: (key: string) => void
}

/** `T` is the response body of the submit endpoint. */
interface ServiceFormProps<T> {
  vehicleId: number
  today: string
  services: { id: number; name: string }[]
  onSaved: (response: T) => void
  /** Prefill; the manual entry form starts blank. */
  initial?: ServiceFormValues
  /** Defaults to the vehicle's service-records endpoint. */
  submitUrl?: string
  submitMethod?: 'POST' | 'PUT'
  submitLabel?: string
  /** Merged into the request body. */
  extraBody?: Record<string, unknown>
  /** Extra checks before submit; returns field messages keyed like server fields. */
  validateExtra?: () => Fields
  /** `initial` was read from a receipt: note what the reader missed. */
  fromReceipt?: boolean
  /** Extra fields rendered before the line items. */
  renderExtra?: (helpers: ExtraFieldHelpers) => ReactNode
  /** Non-blocking notices shown above the actions. */
  renderNotices?: (values: NoticeValues) => ReactNode
  /** Holds submit while something the save depends on is still changing. */
  submitDisabled?: boolean
  /** Handles a 409 in place of the generic error; the form stays busy until it settles. */
  onConflict?: () => Promise<void>
  /** Clear the form after saving (manual entry). */
  resetOnSave?: boolean
  /** Reports when a save starts and ends. */
  onSavingChange?: (saving: boolean) => void
  /** In a drawer: adds Cancel and pins the actions to the drawer bottom. */
  onCancel?: () => void
  /** On a page: a control shown in the pinned bar between the line total and submit. */
  barAction?: ReactNode
}

const AMOUNT_MESSAGE = 'Enter dollars and cents, like 49.99.'

let nextKey = 1
const newLine = (): Line => ({
  key: nextKey++,
  serviceId: '',
  description: '',
  amount: '',
  readUnmatched: false,
})

/** Scrolls to the first invalid field in screen order and focuses it, or to the message. */
function showFirstError(form: HTMLFormElement) {
  const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"]')
  // A group of choices takes focus on its first choice.
  const field = invalid?.matches('fieldset') ? invalid.querySelector<HTMLElement>('input') : invalid
  field?.focus({ preventScroll: true })
  const target = invalid ?? form.querySelector('[role="alert"]')
  target?.scrollIntoView({ block: 'center' })
}

export function ServiceForm<T = unknown>({
  vehicleId,
  today,
  services,
  onSaved,
  initial,
  submitUrl = `/api/vehicles/${vehicleId}/service-records`,
  submitMethod = 'POST',
  submitLabel = 'Save service',
  extraBody,
  validateExtra,
  fromReceipt = false,
  renderExtra,
  renderNotices,
  submitDisabled = false,
  onConflict,
  resetOnSave = true,
  onSavingChange,
  onCancel,
  barAction,
}: ServiceFormProps<T>) {
  const id = useId()
  const [date, setDate] = useState(initial?.date ?? today)
  const [odometer, setOdometer] = useState(initial?.odometer ?? '')
  const [shop, setShop] = useState(initial?.shop ?? '')
  const [total, setTotal] = useState(initial?.total ?? '')
  const [lines, setLines] = useState<Line[]>(() =>
    initial && initial.lines.length > 0
      ? initial.lines.map((line) => ({
          ...newLine(),
          ...line,
          readUnmatched: fromReceipt && line.serviceId === '',
        }))
      : [newLine()],
  )
  const [fieldErrors, setFieldErrors] = useState<Fields>({})
  // These two errors can come from the previous vehicle's readings and codes.
  const [errorsVehicle, setErrorsVehicle] = useState(vehicleId)
  if (errorsVehicle !== vehicleId) {
    setErrorsVehicle(vehicleId)
    setFieldErrors((f) => ({ ...f, odometer: undefined, minderCode: undefined }))
  }
  const [formError, setFormError] = useState<string | null>(null)
  // Counts failed submits, so each one moves to its first error.
  const [failures, setFailures] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const [saving, setSaving] = useState(false)
  const dateRef = useRef<HTMLInputElement>(null)
  const odometerRef = useRef<HTMLInputElement>(null)
  const selectRefs = useRef(new Map<number, HTMLSelectElement>())
  // A line added by "Add line" takes focus when its select mounts.
  const focusOnMount = useRef<number | null>(null)

  useEffect(() => {
    if (failures > 0 && formRef.current) showFirstError(formRef.current)
  }, [failures])

  const serviceName = (serviceId: string) =>
    services.find((s) => String(s.id) === serviceId)?.name ?? ''

  function edited(...keys: string[]) {
    setFieldErrors((f) => {
      const next = { ...f }
      for (const key of keys) delete next[key]
      return next
    })
  }

  function updateLine(index: number, patch: Partial<Line>, ...keys: string[]) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)))
    edited(...keys.map((k) => `items.${index}.${k}`))
  }

  function pickService(index: number, serviceId: string) {
    const line = lines[index]
    const previous = serviceName(line.serviceId)
    // Fill an empty description, or one that still matches the previous pick.
    const fill = line.description.trim() === '' || line.description === previous
    updateLine(
      index,
      { serviceId, description: fill ? serviceName(serviceId) : line.description },
      'serviceId',
      'description',
    )
  }

  function addLine() {
    const line = newLine()
    focusOnMount.current = line.key
    setLines((current) => [...current, line])
  }

  function removeLine(index: number) {
    // Focus the previous line, or the next one when removing the first.
    const target = index > 0 ? lines[index - 1] : lines[1]
    setLines((current) => current.filter((_, i) => i !== index))
    // Line errors are keyed by position, so they no longer line up.
    setFieldErrors((f) =>
      Object.fromEntries(Object.entries(f).filter(([key]) => !key.startsWith('items.'))),
    )
    selectRefs.current.get(target.key)?.focus()
  }

  async function save(body: ServiceRecordInput) {
    setSaving(true)
    onSavingChange?.(true)
    setFormError(null)
    const result = await submitJson<T>(submitUrl, submitMethod, { ...body, ...extraBody })
    const conflict = !result.ok && 'error' in result && result.status === 409
    if (conflict && onConflict) await onConflict()
    setSaving(false)
    onSavingChange?.(false)
    if (result.ok) {
      if (resetOnSave) {
        setDate(today)
        setOdometer('')
        setShop('')
        setTotal('')
        setLines([newLine()])
      }
      onSaved(result.data)
    } else if ('fields' in result) {
      setFieldErrors(result.fields)
      setFailures((n) => n + 1)
    } else if (!(conflict && onConflict)) {
      setFormError(result.error)
      setFailures((n) => n + 1)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitDisabled) return
    const errors: Fields = {}
    // Date and number inputs report '' for partial or unparseable entries, so
    // badInput is the only way to tell those apart from a blank field.
    if (date === '' || dateRef.current?.validity.badInput) errors.date = 'Enter a valid date.'
    const miles = odometer.trim()
    if (odometerRef.current?.validity.badInput || (miles !== '' && !/^\d+$/.test(miles))) {
      errors.odometer = 'Enter whole miles.'
    }
    const totalCents = total.trim() === '' ? null : parseDollarsToCents(total)
    if (totalCents === null && total.trim() !== '') errors.totalCents = AMOUNT_MESSAGE

    const items = lines.map((line, index) => {
      const description = line.description.trim() || serviceName(line.serviceId)
      if (description === '') {
        errors[`items.${index}.description`] = 'Pick a service or enter a description.'
      }
      const amountCents = line.amount.trim() === '' ? null : parseDollarsToCents(line.amount)
      if (amountCents === null && line.amount.trim() !== '') {
        errors[`items.${index}.amountCents`] = AMOUNT_MESSAGE
      }
      return {
        description,
        serviceId: line.serviceId === '' ? null : Number(line.serviceId),
        amountCents,
      }
    })

    Object.assign(errors, validateExtra?.())
    setFieldErrors(errors)
    if (Object.values(errors).some(Boolean)) {
      setFailures((n) => n + 1)
      return
    }
    void save({
      date,
      odometer: miles === '' ? null : Number(miles),
      shop: shop.trim() || null,
      totalCents,
      items,
    })
  }

  const amounts = lines.map((line) => (line.amount.trim() === '' ? null : parseDollarsToCents(line.amount)))
  const lineSum = amounts.some((a) => a !== null)
    ? amounts.reduce<number>((sum, a) => sum + (a ?? 0), 0)
    : null

  const errorId = (key: string) => `${id}-${key.replace(/\./g, '-')}-error`
  const noteId = (key: string) => `${id}-${key.replace(/\./g, '-')}-note`
  const notes = fromReceipt && initial ? reviewNotes(initial, { date, odometer, shop, total, lines }) : null
  const describe = (key: string, noted = false) =>
    fieldErrors[key] ? errorId(key) : noted ? noteId(key) : undefined

  /** The field's error, or what the reader missed. */
  const message = (key: string, noted: boolean | undefined, note = 'Not found on receipt') =>
    noted && !fieldErrors[key] ? (
      <FieldNote id={noteId(key)}>{note}</FieldNote>
    ) : (
      <FieldError id={errorId(key)} message={fieldErrors[key]} />
    )
  const submit = (
    <Button type="submit" disabled={saving || submitDisabled}>
      <Check aria-hidden />
      {saving ? 'Saving...' : submitLabel}
    </Button>
  )

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-4">
      {notes && (
        <p role="status" className="text-sm font-semibold text-soon empty:-mt-4">
          {notes.summary}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${id}-date`}>Date</Label>
          <Input
            id={`${id}-date`}
            ref={dateRef}
            type="date"
            max={today}
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              edited('date')
            }}
            aria-invalid={Boolean(fieldErrors.date)}
            aria-describedby={describe('date', notes?.missing.has('date'))}
          />
          {message('date', notes?.missing.has('date'))}
        </div>
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${id}-odometer`}>Odometer (optional)</Label>
          <Input
            id={`${id}-odometer`}
            ref={odometerRef}
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={odometer}
            onChange={(e) => {
              setOdometer(e.target.value)
              edited('odometer')
            }}
            aria-invalid={Boolean(fieldErrors.odometer)}
            aria-describedby={describe('odometer', notes?.missing.has('odometer'))}
          />
          {message('odometer', notes?.missing.has('odometer'))}
        </div>
        <div className="col-span-2 grid gap-1.5">
          <Label htmlFor={`${id}-shop`}>Shop (optional)</Label>
          <Input
            id={`${id}-shop`}
            type="text"
            maxLength={100}
            autoComplete="off"
            value={shop}
            onChange={(e) => {
              setShop(e.target.value)
              edited('shop')
            }}
            aria-invalid={Boolean(fieldErrors.shop)}
            aria-describedby={describe('shop', notes?.missing.has('shop'))}
          />
          {message('shop', notes?.missing.has('shop'))}
        </div>
      </div>

      {renderExtra?.({ fieldErrors, errorId, clearError: (key) => edited(key) })}

      <fieldset className="grid gap-4">
        <legend className="mb-2 text-[13px] font-bold text-ink-2">Line items</legend>
        {notes?.noLines && <FieldNote>No line items found on receipt</FieldNote>}
        {lines.map((line, index) => {
          const n = index + 1
          const key = (name: string) => `items.${index}.${name}`
          const unmatched = notes?.unmatched[index]
          return (
            <div key={line.key} className="grid gap-2 not-first-of-type:border-t not-first-of-type:border-line not-first-of-type:pt-4">
              <div className="flex gap-1">
                <Label htmlFor={`${id}-${line.key}-description`} className="sr-only">
                  Description for line {n}
                </Label>
                <Input
                  id={`${id}-${line.key}-description`}
                  type="text"
                  maxLength={200}
                  autoComplete="off"
                  placeholder="Description"
                  value={line.description}
                  onChange={(e) => updateLine(index, { description: e.target.value }, 'description')}
                  aria-invalid={Boolean(fieldErrors[key('description')])}
                  aria-describedby={describe(key('description'))}
                />
                {lines.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeLine(index)}
                    aria-label={`Remove line ${n}`}
                    className="-mr-2 size-11 text-ink-3"
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <Label htmlFor={`${id}-${line.key}-service`} className="sr-only">
                  Service for line {n}
                </Label>
                <NativeSelect
                  id={`${id}-${line.key}-service`}
                  ref={(el) => {
                    if (!el) {
                      selectRefs.current.delete(line.key)
                      return
                    }
                    selectRefs.current.set(line.key, el)
                    if (focusOnMount.current === line.key) {
                      focusOnMount.current = null
                      el.focus()
                    }
                  }}
                  value={line.serviceId}
                  onChange={(e) => pickService(index, e.target.value)}
                  aria-invalid={Boolean(fieldErrors[key('serviceId')])}
                  aria-describedby={describe(key('serviceId'), unmatched)}
                >
                  <option value="">Other (not tracked)</option>
                  {services.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
                </NativeSelect>
                <Label htmlFor={`${id}-${line.key}-amount`} className="sr-only">
                  Amount in dollars for line {n}
                </Label>
                <Input
                  id={`${id}-${line.key}-amount`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="$ Amount"
                  value={line.amount}
                  onChange={(e) => updateLine(index, { amount: e.target.value }, 'amountCents')}
                  aria-invalid={Boolean(fieldErrors[key('amountCents')])}
                  aria-describedby={describe(key('amountCents'))}
                  className="text-right"
                />
              </div>
              <FieldError
                id={errorId(key('description'))}
                message={fieldErrors[key('description')]}
              />
              {message(key('serviceId'), unmatched, 'No match, pick a service?')}
              <FieldError
                id={errorId(key('amountCents'))}
                message={fieldErrors[key('amountCents')]}
              />
            </div>
          )
        })}
        <FieldError id={errorId('items')} message={fieldErrors.items} />
        <div>
          <Button type="button" variant="link" onClick={addLine} className="min-h-11 has-[>svg]:px-0">
            <Plus aria-hidden />
            Add line item
          </Button>
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3 border-t border-line-strong pt-4">
        <div className="grid content-start gap-1.5">
          <p className="text-sm leading-none font-medium text-ink-2">Line items total</p>
          <p className="flex h-11 items-center text-xl font-bold">
            {lineSum === null ? '-' : formatCents(lineSum)}
          </p>
        </div>
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${id}-total`}>Total $ (optional)</Label>
          <Input
            id={`${id}-total`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={total}
            onChange={(e) => {
              setTotal(e.target.value)
              edited('totalCents')
            }}
            aria-invalid={Boolean(fieldErrors.totalCents)}
            aria-describedby={describe('totalCents', notes?.missing.has('total'))}
          />
          {message('totalCents', notes?.missing.has('total'))}
        </div>
      </div>

      {renderNotices?.({ date, total, amounts: lines.map((line) => line.amount) })}

      <FieldError message={formError} />
      {onCancel ? (
        <FormActions>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          {submit}
        </FormActions>
      ) : (
        <PageActionBar>
          <div className="flex items-center gap-2">
            <p className="mr-auto min-w-0">
              <span className="block text-xs text-ink-3">Line items</span>
              <span className="text-lg leading-tight font-bold">
                {lineSum === null ? '-' : formatCents(lineSum)}
              </span>
            </p>
            {barAction}
            {submit}
          </div>
        </PageActionBar>
      )}
    </form>
  )
}
