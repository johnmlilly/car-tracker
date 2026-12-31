import { Check, Plus, X } from 'lucide-react'
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ServiceRecordInput } from '../shared/api'
import { formatCents, parseDollarsToCents } from '../shared/money'
import { submitJson } from './api'
import { FieldError, FormActions, NativeSelect } from './FormBits'

interface Line {
  key: number
  /** '' means "Other (not tracked)". */
  serviceId: string
  description: string
  amount: string
}

export type Fields = Record<string, string | undefined>

/** Starting values for the form, as the user would type them. */
export interface ServiceFormValues {
  date: string
  odometer: string
  shop: string
  total: string
  lines: { serviceId: string; description: string; amount: string }[]
}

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
  /** Extra fields rendered after the line items. */
  renderExtra?: (helpers: ExtraFieldHelpers) => ReactNode
  /** Non-blocking notices shown above the actions. */
  renderNotices?: (values: NoticeValues) => ReactNode
  /** Holds submit while something the save depends on is still changing. */
  submitDisabled?: boolean
  /** Shown in place of the generic error when the server answers 409. */
  conflictMessage?: ReactNode
  /** Clear the form and show "Service saved." after saving (manual entry). */
  resetOnSave?: boolean
  /** Reports when a save starts and ends. */
  onSavingChange?: (saving: boolean) => void
  /** In a drawer: adds Cancel and pins the actions to the drawer bottom. */
  onCancel?: () => void
}

const AMOUNT_MESSAGE = 'Enter dollars and cents, like 49.99.'

let nextKey = 1
const newLine = (): Line => ({ key: nextKey++, serviceId: '', description: '', amount: '' })

const ErrorText = FieldError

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
  renderExtra,
  renderNotices,
  submitDisabled = false,
  conflictMessage,
  resetOnSave = true,
  onSavingChange,
  onCancel,
}: ServiceFormProps<T>) {
  const id = useId()
  const [date, setDate] = useState(initial?.date ?? today)
  const [odometer, setOdometer] = useState(initial?.odometer ?? '')
  const [shop, setShop] = useState(initial?.shop ?? '')
  const [total, setTotal] = useState(initial?.total ?? '')
  const [lines, setLines] = useState<Line[]>(() =>
    initial && initial.lines.length > 0
      ? initial.lines.map((line) => ({ ...newLine(), ...line }))
      : [newLine()],
  )
  const [fieldErrors, setFieldErrors] = useState<Fields>({})
  // These two errors can come from the previous vehicle's readings and codes.
  const [errorsVehicle, setErrorsVehicle] = useState(vehicleId)
  if (errorsVehicle !== vehicleId) {
    setErrorsVehicle(vehicleId)
    setFieldErrors((f) => ({ ...f, odometer: undefined, minderCode: undefined }))
  }
  const [formError, setFormError] = useState<ReactNode>(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const dateRef = useRef<HTMLInputElement>(null)
  const odometerRef = useRef<HTMLInputElement>(null)
  const selectRefs = useRef(new Map<number, HTMLSelectElement>())
  // A line added by "Add line" takes focus when its select mounts.
  const focusOnMount = useRef<number | null>(null)

  const serviceName = (serviceId: string) =>
    services.find((s) => String(s.id) === serviceId)?.name ?? ''

  function edited(...keys: string[]) {
    setSaved(false)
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
    setSaved(false)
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
    setSaved(false)
  }

  async function save(body: ServiceRecordInput) {
    setSaving(true)
    onSavingChange?.(true)
    setFormError(null)
    const result = await submitJson<T>(submitUrl, submitMethod, { ...body, ...extraBody })
    setSaving(false)
    onSavingChange?.(false)
    if (result.ok) {
      if (resetOnSave) {
        setDate(today)
        setOdometer('')
        setShop('')
        setTotal('')
        setLines([newLine()])
        setSaved(true)
      }
      onSaved(result.data)
    } else if ('fields' in result) {
      setFieldErrors(result.fields)
    } else {
      setFormError(result.status === 409 && conflictMessage ? conflictMessage : result.error)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitDisabled) return
    setSaved(false)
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
    if (Object.values(errors).some(Boolean)) return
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
  const describe = (key: string) => (fieldErrors[key] ? errorId(key) : undefined)

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid content-start gap-1.5">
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
            aria-describedby={describe('date')}
          />
          <ErrorText id={errorId('date')} message={fieldErrors.date} />
        </div>
        <div className="grid content-start gap-1.5">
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
            aria-describedby={describe('odometer')}
          />
          <ErrorText id={errorId('odometer')} message={fieldErrors.odometer} />
        </div>
        <div className="grid content-start gap-1.5">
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
            aria-describedby={describe('shop')}
          />
          <ErrorText id={errorId('shop')} message={fieldErrors.shop} />
        </div>
        <div className="grid content-start gap-1.5">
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
            aria-describedby={describe('totalCents')}
          />
          <ErrorText id={errorId('totalCents')} message={fieldErrors.totalCents} />
        </div>
      </div>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-[13px] font-bold text-ink-2">Line items</legend>
        {lines.map((line, index) => {
          const n = index + 1
          const key = (name: string) => `items.${index}.${name}`
          return (
            <div
              key={line.key}
              className="grid gap-2 rounded-md border border-line bg-surface-2 p-3 [&_input]:bg-surface [&_select]:bg-surface"
            >
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`${id}-${line.key}-service`}>
                    Service <span className="sr-only">for line {n}</span>
                  </Label>
                  {lines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeLine(index)}
                      className="-my-1 text-ink-3"
                    >
                      <X aria-hidden />
                      Remove <span className="sr-only">line {n}</span>
                    </Button>
                  )}
                </div>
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
                  aria-describedby={describe(key('serviceId'))}
                >
                  <option value="">Other (not tracked)</option>
                  {services.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
                </NativeSelect>
                <ErrorText id={errorId(key('serviceId'))} message={fieldErrors[key('serviceId')]} />
              </div>
              <div className="grid grid-cols-[1fr_7rem] gap-2">
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-${line.key}-description`}>
                    Description <span className="sr-only">for line {n}</span>
                  </Label>
                  <Input
                    id={`${id}-${line.key}-description`}
                    type="text"
                    maxLength={200}
                    autoComplete="off"
                    value={line.description}
                    onChange={(e) => updateLine(index, { description: e.target.value }, 'description')}
                    aria-invalid={Boolean(fieldErrors[key('description')])}
                    aria-describedby={describe(key('description'))}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-${line.key}-amount`}>
                    Amount $ <span className="sr-only">for line {n}</span>
                  </Label>
                  <Input
                    id={`${id}-${line.key}-amount`}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={line.amount}
                    onChange={(e) => updateLine(index, { amount: e.target.value }, 'amountCents')}
                    aria-invalid={Boolean(fieldErrors[key('amountCents')])}
                    aria-describedby={describe(key('amountCents'))}
                    className="text-right"
                  />
                </div>
              </div>
              <ErrorText
                id={errorId(key('description'))}
                message={fieldErrors[key('description')]}
              />
              <ErrorText
                id={errorId(key('amountCents'))}
                message={fieldErrors[key('amountCents')]}
              />
            </div>
          )
        })}
        <ErrorText id={errorId('items')} message={fieldErrors.items} />
        <div>
          <Button type="button" variant="link" onClick={addLine}>
            <Plus aria-hidden />
            Add line item
          </Button>
        </div>
        {lineSum !== null && (
          <p className="flex items-baseline justify-between border-t border-dashed border-line-strong px-1 pt-3">
            <span className="text-ink-2">Line items total</span>
            <strong className="text-xl">{formatCents(lineSum)}</strong>
          </p>
        )}
      </fieldset>

      {renderExtra?.({ fieldErrors, errorId, clearError: (key) => edited(key) })}

      {renderNotices?.({ date, total, amounts: lines.map((line) => line.amount) })}

      <FieldError message={formError} />
      {onCancel ? (
        <FormActions>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || submitDisabled}>
            <Check aria-hidden />
            {saving ? 'Saving...' : submitLabel}
          </Button>
        </FormActions>
      ) : (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={saving || submitDisabled}>
            <Check aria-hidden />
            {saving ? 'Saving...' : submitLabel}
          </Button>
          <p role="status" className="text-sm text-ok">
            {saved ? 'Service saved.' : ''}
          </p>
        </div>
      )}
    </form>
  )
}
