import { Receipt } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReceiptDetail, ReceiptVehicleInput } from '../shared/api'
import { formatCents } from '../shared/money'
import { apiRequest, submitJson } from './api'
import { DeleteControl } from './ConfirmDelete'
import { centsToInput, formatDate } from './format'
import { FieldError, NativeSelect } from './FormBits'
import { Link } from './Link'
import { PageShell } from './PageShell'
import { ReceiptViewer } from './ReceiptViewer'
import { findDuplicate, totalMismatch } from './reviewChecks'
import { navigate } from './route'
import { ServiceForm, type ExtraFieldHelpers, type NoticeValues, type ServiceFormValues } from './ServiceForm'
import { useMediaQuery } from './useMediaQuery'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const CHOOSE_CODE = 'Choose which Minder code was serviced.'

function initialValues(extraction: NonNullable<ReceiptDetail['extraction']>): ServiceFormValues {
  return {
    date: extraction.date ?? '',
    odometer: extraction.odometer === null ? '' : String(extraction.odometer),
    shop: extraction.shop ?? '',
    total: centsToInput(extraction.totalCents),
    lines: extraction.lineItems.map((line) => ({
      serviceId: line.suggestedServiceId === null ? '' : String(line.suggestedServiceId),
      description: line.description,
      amount: centsToInput(line.amountCents),
    })),
  }
}

const fileUrl = (receipt: ReceiptDetail) => `/api/receipts/${receipt.id}/file`

/** The receipt beside the form on wide screens, pinned while the form scrolls. */
function PinnedReceipt({ receipt }: { receipt: ReceiptDetail }) {
  const url = fileUrl(receipt)
  if (receipt.contentType === 'application/pdf') {
    return (
      <div className="sticky top-6 grid gap-2">
        <iframe
          src={url}
          title="Receipt PDF"
          className="h-[calc(100svh-6rem)] w-full rounded-md border border-line"
        />
        <a
          href={url}
          target="_blank"
          rel="noopener"
          className="text-sm font-semibold text-brand-text hover:underline"
        >
          Open PDF in a new tab
        </a>
      </div>
    )
  }
  return (
    // Focusable so a long receipt can be scrolled from the keyboard.
    <div
      role="region"
      aria-label="Receipt"
      tabIndex={0}
      className="sticky top-6 max-h-[calc(100svh-3rem)] overflow-auto rounded-md border border-line outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <img src={url} alt="Receipt" className="w-full" />
    </div>
  )
}

/** Opens the receipt on phones, where it isn't beside the form. */
function ViewReceipt({ receipt }: { receipt: ReceiptDetail }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const label = (
    <>
      <Receipt aria-hidden />
      <span className="max-[374px]:sr-only">View receipt</span>
    </>
  )
  if (receipt.contentType === 'application/pdf') {
    return (
      <Button variant="outline" asChild>
        <a href={fileUrl(receipt)} target="_blank" rel="noopener">
          {label}
        </a>
      </Button>
    )
  }
  return (
    <>
      <Button ref={buttonRef} type="button" variant="outline" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ReceiptViewer
        receiptId={receipt.id}
        caption={receipt.vehicle?.name ?? 'No vehicle'}
        open={open}
        onOpenChange={setOpen}
        returnFocus={buttonRef}
      />
    </>
  )
}

interface MinderFieldProps {
  code: string
  onCode: (code: string) => void
  receiptCode: string | null
  openCode: string | null
  helpers: ExtraFieldHelpers
}

/** Minder code on the receipt, with the mismatch choice when it differs from the open code. */
function MinderField({ code, onCode, receiptCode, openCode, helpers }: MinderFieldProps) {
  const id = useId()
  const { fieldErrors, errorId, clearError } = helpers
  const mismatch = receiptCode !== null && openCode !== null && receiptCode !== openCode
  const error = fieldErrors.minderCode
  const describedBy = error ? errorId('minderCode') : undefined
  const errorText = <FieldError id={errorId('minderCode')} message={error} />
  const choose = (choice: string) => {
    onCode(choice)
    clearError('minderCode')
  }

  return (
    <div className="grid gap-3">
      {mismatch && (
        <fieldset
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className="rounded-md border border-soon-bar bg-soon-soft p-3"
        >
          <legend className="px-1 text-sm font-semibold">Which Minder code was serviced?</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              { choice: receiptCode, source: 'On the receipt' },
              { choice: openCode, source: 'Logged and open' },
            ].map(({ choice, source }) => (
              <label
                key={choice}
                className="relative grid min-h-16 cursor-pointer content-center rounded-md border border-field-line bg-surface px-3 py-2 has-checked:border-brand has-checked:bg-brand has-checked:text-brand-ink has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
              >
                <input
                  type="radio"
                  name={`${id}-minder-choice`}
                  value={choice}
                  checked={code === choice}
                  onChange={() => choose(choice)}
                  className="sr-only"
                />
                <span className="text-xl leading-tight font-bold">{choice}</span>
                <span className="text-[13px]">{source}</span>
              </label>
            ))}
          </div>
          {errorText}
        </fieldset>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-minder`}>
          {mismatch ? 'Or enter another code' : 'Minder code on receipt (optional)'}
        </Label>
        <Input
          id={`${id}-minder`}
          type="text"
          autoComplete="off"
          maxLength={20}
          value={code}
          onChange={(e) => choose(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
        />
        {!mismatch && errorText}
      </div>
    </div>
  )
}

interface VehiclePickerProps {
  receipt: ReceiptDetail
  disabled: boolean
  /** Why the last confirm was refused; cleared by the next change. */
  notice: string | null
  onChangingChange: (changing: boolean) => void
  onChanged: (receipt: ReceiptDetail) => void
}

/** Moves the receipt to another vehicle as soon as one is picked. */
function VehiclePicker({ receipt, disabled, notice, onChangingChange, onChanged }: VehiclePickerProps) {
  const id = useId()
  const [pending, setPending] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const selectRef = useRef<HTMLSelectElement>(null)
  const message = error ?? notice

  // The picker is disabled until the refused confirm settles.
  useEffect(() => {
    if (!notice || disabled) return
    selectRef.current?.focus({ preventScroll: true })
    selectRef.current?.scrollIntoView({ block: 'center' })
  }, [notice, disabled])

  async function change(vehicleId: number) {
    if (pending !== null) return
    setPending(vehicleId)
    onChangingChange(true)
    setError(null)
    const body: ReceiptVehicleInput = { vehicleId }
    const result = await submitJson<ReceiptDetail>(`/api/receipts/${receipt.id}/vehicle`, 'PUT', body)
    setPending(null)
    onChangingChange(false)
    if (result.ok) onChanged(result.data)
    else setError("Couldn't change the vehicle. Try again.")
  }

  return (
    <div className="grid min-w-0 flex-1 gap-1.5 sm:max-w-xs">
      <Label htmlFor={`${id}-vehicle`}>Vehicle</Label>
      <NativeSelect
        id={`${id}-vehicle`}
        ref={selectRef}
        value={pending ?? receipt.vehicle?.id}
        onChange={(e) => void change(Number(e.target.value))}
        disabled={disabled}
        aria-invalid={Boolean(message)}
        aria-describedby={message ? `${id}-vehicle-error` : undefined}
      >
        {receipt.vehicles.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </NativeSelect>
      <FieldError id={`${id}-vehicle-error`} message={message} />
    </div>
  )
}

/** Likely mistakes to look at before confirming; none of them block Confirm. */
function ReviewWarnings({ receipt, values }: { receipt: ReceiptDetail; values: NoticeValues }) {
  const mismatch = totalMismatch(values.total, values.amounts)
  const duplicate = findDuplicate(values.date, values.total, receipt.existingRecords)
  const box = 'rounded-md border border-soon-bar bg-soon-soft p-3 text-sm'
  return (
    <div role="status" className="grid gap-2 empty:-mt-4">
      {mismatch && (
        <p className={box}>
          Line items add up to {formatCents(mismatch.lineSumCents)}, but the total is{' '}
          {formatCents(mismatch.totalCents)}. Tax, fees, or a discount may explain it.
        </p>
      )}
      {duplicate && (
        <p className={box}>
          Possible duplicate: a service on {formatDate(duplicate.date)} for{' '}
          {formatCents(duplicate.totalCents)} is already saved for this vehicle.{' '}
          <a
            href={`/vehicles/${receipt.vehicle?.id}/services?record=${duplicate.id}`}
            target="_blank"
            rel="noopener"
            className="font-semibold text-brand-text hover:underline"
          >
            View it in a new tab
          </a>
        </p>
      )}
    </div>
  )
}

function codeMismatch({ extraction, openMinderCode }: ReceiptDetail): boolean {
  const code = extraction?.minderCode ?? null
  return code !== null && openMinderCode !== null && code !== openMinderCode
}

/** With a mismatch, the user must pick a code before confirming. */
function initialCode(receipt: ReceiptDetail): string {
  return codeMismatch(receipt) ? '' : (receipt.extraction?.minderCode ?? '')
}

interface ReviewContentProps {
  receipt: ReceiptDetail
  onReceipt: (receipt: ReceiptDetail) => void
}

function ReviewContent({ receipt, onReceipt }: ReviewContentProps) {
  const extraction = receipt.extraction
  const receiptCode = extraction?.minderCode ?? null
  const openCode = receipt.openMinderCode
  const mismatch = codeMismatch(receipt)
  const [minderCode, setMinderCode] = useState(() => initialCode(receipt))
  const [saving, setSaving] = useState(false)
  const [changingVehicle, setChangingVehicle] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const wide = useMediaQuery('(min-width: 1024px)')
  const isMinder = receipt.scheduleModel === 'minder'

  if (receipt.status !== 'review' || !extraction || !receipt.vehicle) {
    return (
      <>
        <h1 className="mb-2 text-[26px] font-bold">Review receipt</h1>
        <p className="mb-4">
          {receipt.status === 'confirmed'
            ? 'This receipt has already been confirmed.'
            : "This receipt isn't ready to review."}
        </p>
        <Link href="/receipts" className="text-sm font-semibold text-brand-text hover:underline">
          Back to receipts
        </Link>
      </>
    )
  }
  const vehicle = receipt.vehicle

  function showReceipt(changed: ReceiptDetail) {
    // The open code belongs to the vehicle, so the choice starts over with a new one.
    if (changed.vehicle?.id !== vehicle.id) setMinderCode(initialCode(changed))
    onReceipt(changed)
  }

  /** Confirm was refused: show the receipt as it is now, keeping the edits. */
  async function handleConflict() {
    try {
      const current = await apiRequest<ReceiptDetail>(`/api/receipts/${receipt.id}`)
      showReceipt(current)
      setNotice(
        current.vehicle && current.vehicle.id !== vehicle.id
          ? `Not saved: this receipt was moved to ${current.vehicle.name}. Check the vehicle, then confirm again.`
          : "Couldn't confirm. Try again.",
      )
    } catch (err) {
      console.error(err)
      setNotice("Not saved: this receipt changed. Check your connection, then confirm again.")
    }
  }

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold">Review receipt</h1>
        <DeleteControl
          url={`/api/receipts/${receipt.id}`}
          label="receipt"
          onDeleted={() => navigate('/receipts')}
          showText
        />
      </div>
      <div className="mb-6 flex">
        <VehiclePicker
          receipt={receipt}
          disabled={saving}
          notice={notice}
          onChangingChange={setChangingVehicle}
          onChanged={(changed) => {
            setNotice(null)
            showReceipt(changed)
          }}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {wide && (
          <div>
            <PinnedReceipt receipt={receipt} />
          </div>
        )}
        <ServiceForm
          vehicleId={vehicle.id}
          today={receipt.today}
          services={receipt.services}
          initial={initialValues(extraction)}
          submitUrl={`/api/receipts/${receipt.id}/confirm`}
          submitLabel="Confirm"
          fromReceipt
          barAction={!wide && <ViewReceipt receipt={receipt} />}
          resetOnSave={false}
          extraBody={{
            vehicleId: vehicle.id,
            minderCode: isMinder && minderCode.trim() !== '' ? minderCode.trim() : null,
          }}
          validateExtra={() =>
            isMinder && mismatch && minderCode.trim() === '' ? { minderCode: CHOOSE_CODE } : {}
          }
          renderExtra={(helpers) =>
            isMinder && (
              <MinderField
                code={minderCode}
                onCode={setMinderCode}
                receiptCode={receiptCode}
                openCode={openCode}
                helpers={helpers}
              />
            )
          }
          renderNotices={(values) => <ReviewWarnings receipt={receipt} values={values} />}
          submitDisabled={changingVehicle}
          onSavingChange={(next) => {
            setSaving(next)
            if (next) setNotice(null)
          }}
          onConflict={handleConflict}
          onSaved={() => navigate(`/vehicles/${vehicle.id}/services`)}
        />
      </div>
    </>
  )
}

export function ReceiptReviewPage({ id }: { id: number }) {
  return (
    <PageShell<ReceiptDetail>
      url={`/api/receipts/${id}`}
      loadingText="Loading receipt..."
      errorText="Couldn't load this receipt."
      notFoundTitle="Receipt not found"
      notFoundText="There's no receipt at this address."
    >
      {(data, _refresh, replace) => <ReviewContent receipt={data} onReceipt={replace} />}
    </PageShell>
  )
}
