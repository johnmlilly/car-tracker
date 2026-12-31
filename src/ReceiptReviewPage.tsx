import { useId, useState } from 'react'
import type { ReceiptDetail, ReceiptVehicleInput } from '../shared/api'
import { formatCents } from '../shared/money'
import { submitJson } from './api'
import { DeleteControl } from './ConfirmDelete'
import { centsToInput, formatDate } from './format'
import { FieldError, NativeSelect } from './FormBits'
import { Link } from './Link'
import { PageShell } from './PageShell'
import { findDuplicate, totalMismatch } from './reviewChecks'
import { navigate } from './route'
import { ServiceForm, type ExtraFieldHelpers, type NoticeValues, type ServiceFormValues } from './ServiceForm'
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

function ReceiptImage({ receipt }: { receipt: ReceiptDetail }) {
  const url = `/api/receipts/${receipt.id}/file`
  if (receipt.contentType === 'application/pdf') {
    return (
      <div className="grid gap-2">
        <iframe
          src={url}
          title="Receipt PDF"
          className="h-[70vh] w-full rounded-md border border-line"
        />
        {/* Some browsers (iPhone Safari) show only the first page inline. */}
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
    <img
      src={url}
      alt="Receipt"
      className="w-full rounded-md border border-line object-contain"
    />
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

  return (
    <div className="grid gap-2">
      {mismatch && (
        <fieldset
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className="rounded-md border border-soon-bar bg-soon-soft p-3"
        >
          <legend className="px-1 text-sm font-medium">Minder code mismatch</legend>
          <p className="mb-2 text-sm">
            The receipt shows {receiptCode}, but the open logged code is {openCode}. Which code
            was serviced?
          </p>
          {[receiptCode, openCode].map((choice) => (
            <label key={choice} className="flex items-center gap-2 py-1 text-sm">
              <input
                type="radio"
                name={`${id}-minder-choice`}
                value={choice}
                checked={code === choice}
                onChange={() => {
                  onCode(choice)
                  clearError('minderCode')
                }}
              />
              {choice}
            </label>
          ))}
        </fieldset>
      )}
      <div>
        <Label htmlFor={`${id}-minder`}>Minder code on receipt (optional)</Label>
        <Input
          id={`${id}-minder`}
          type="text"
          autoComplete="off"
          maxLength={20}
          value={code}
          onChange={(e) => {
            onCode(e.target.value)
            clearError('minderCode')
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className="mt-1.5"
        />
      </div>
      {error && (
        <p id={errorId('minderCode')} role="alert" className="text-sm text-overdue">
          {error}
        </p>
      )}
    </div>
  )
}

interface VehiclePickerProps {
  receipt: ReceiptDetail
  disabled: boolean
  onChangingChange: (changing: boolean) => void
  onChanged: (receipt: ReceiptDetail) => void
}

/** Moves the receipt to another vehicle as soon as one is picked. */
function VehiclePicker({ receipt, disabled, onChangingChange, onChanged }: VehiclePickerProps) {
  const id = useId()
  const [pending, setPending] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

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
        value={pending ?? receipt.vehicle?.id}
        onChange={(e) => void change(Number(e.target.value))}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-vehicle-error` : undefined}
      >
        {receipt.vehicles.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </NativeSelect>
      <FieldError id={`${id}-vehicle-error`} message={error} />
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
  const isMinder = receipt.scheduleModel === 'minder'

  if (receipt.status !== 'review' || !extraction || !receipt.vehicle) {
    return (
      <>
        <h1 className="mb-2 text-[26px] font-bold">Review receipt</h1>
        <p className="mb-4">This receipt isn&apos;t ready to review.</p>
        <Link href="/receipts" className="text-sm font-semibold text-brand-text hover:underline">
          Back to receipts
        </Link>
      </>
    )
  }
  const vehicle = receipt.vehicle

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
          onChangingChange={setChangingVehicle}
          onChanged={(changed) => {
            setMinderCode(initialCode(changed))
            onReceipt(changed)
          }}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <ReceiptImage receipt={receipt} />
        </div>
        <ServiceForm
          vehicleId={vehicle.id}
          today={receipt.today}
          services={receipt.services}
          initial={initialValues(extraction)}
          submitUrl={`/api/receipts/${receipt.id}/confirm`}
          submitLabel="Confirm service"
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
          onSavingChange={setSaving}
          conflictMessage={
            <>
              This receipt was already confirmed, or its vehicle changed. Pick the vehicle again, or
              go back to the list.{' '}
              <Link href="/receipts" className="font-semibold text-brand-text hover:underline">
                Back to receipts
              </Link>
            </>
          }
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
