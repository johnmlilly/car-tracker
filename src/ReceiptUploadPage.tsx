import { Camera, CircleCheck, FileText, FileUp, ScanText } from 'lucide-react'
import { useEffect, useId, useState, type ChangeEvent, type FormEvent } from 'react'
import type { ReceiptView, VehiclesResponse } from '../shared/api'
import { ApiError, apiRequest } from './api'
import { FieldError, PageActionBar } from './FormBits'
import { PageShell } from './PageShell'
import { classifyFile, prepareReceipt, PrepareError } from './receiptFile'
import { navigate, vehicleParam } from './route'
import { useMounted } from './useMounted'
import { VehiclePhoto } from './VehiclePhoto'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Fields = Partial<Record<'vehicleId' | 'file', string>>
type Phase = 'idle' | 'preparing' | 'uploading' | 'reading'

const PHASE_LABELS: Record<Exclude<Phase, 'idle'>, string> = {
  preparing: 'Preparing photo...',
  uploading: 'Uploading...',
  reading: 'Reading receipt...',
}

const pickerClass = cn(
  buttonVariants({ variant: 'outline', size: 'lg' }),
  'relative cursor-pointer has-disabled:pointer-events-none has-disabled:opacity-50 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
)

/** Revokes the object URL when it is replaced or the form unmounts. */
function useRevokeOnChange(url: string | null) {
  useEffect(() => {
    if (!url) return
    return () => URL.revokeObjectURL(url)
  }, [url])
}

/** Filename hint only; the server decides the type from the file's bytes. */
function receiptFileName(type: string): string {
  switch (type) {
    case 'application/pdf':
      return 'receipt.pdf'
    case 'image/jpeg':
      return 'receipt.jpg'
    default:
      return 'receipt.webp'
  }
}

async function uploadReceipt(vehicleId: string, blob: Blob): Promise<ReceiptView> {
  const form = new FormData()
  form.set('vehicleId', vehicleId)
  form.set('file', blob, receiptFileName(blob.type))
  return apiRequest<ReceiptView>('/api/receipts', { method: 'POST', body: form })
}

function ReceiptUploadForm({ vehicles }: { vehicles: VehiclesResponse['vehicles'] }) {
  const id = useId()
  // "Add receipt" on a vehicle page links here with ?vehicle=<id>; ignore unknown ids.
  const [vehicleId, setVehicleId] = useState(() => {
    const wanted = vehicleParam(window.location.search)
    return vehicles.some((v) => v.id === wanted) ? String(wanted) : ''
  })
  const [file, setFile] = useState<File | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Fields>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  useRevokeOnChange(previewUrl)
  const mounted = useMounted()
  const busy = phase !== 'idle'

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    const kind = classifyFile(chosen)
    setFormError(null)
    if ('error' in kind) {
      setFile(null)
      setPreviewUrl(null)
      setFieldErrors((f) => ({ ...f, file: kind.error }))
      return
    }
    setFile(chosen)
    setPreviewUrl(kind.kind === 'image' ? URL.createObjectURL(chosen) : null)
    setFieldErrors((f) => ({ ...f, file: undefined }))
  }

  async function upload(chosenVehicle: string, chosenFile: File) {
    setFormError(null)
    setPhase(chosenFile.type === 'application/pdf' ? 'uploading' : 'preparing')
    let receipt: ReceiptView
    try {
      const blob = await prepareReceipt(chosenFile)
      setPhase('uploading')
      receipt = await uploadReceipt(chosenVehicle, blob)
    } catch (err) {
      setPhase('idle')
      if (err instanceof PrepareError) {
        setFieldErrors({ file: err.message })
      } else if (err instanceof ApiError && err.status === 400 && err.fields) {
        setFieldErrors(err.fields)
      } else if (err instanceof ApiError && err.status === 413) {
        setFieldErrors({ file: err.message })
      } else {
        console.error(err)
        setFormError("Couldn't upload. Check your connection and try again.")
      }
      return
    }

    // The receipt is stored; a failed read leaves it pending with a retry on the list.
    setPhase('reading')
    try {
      await apiRequest<ReceiptView>(`/api/receipts/${receipt.id}/read`, { method: 'POST' })
      if (mounted.current) navigate(`/receipts/${receipt.id}/review`)
    } catch (err) {
      console.error(err)
      if (mounted.current) navigate('/receipts', { uploaded: 'unread' })
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const errors: Fields = {}
    if (vehicleId === '') errors.vehicleId = 'Choose a vehicle.'
    if (!file) errors.file = 'Choose a photo or PDF.'
    setFieldErrors(errors)
    if (errors.vehicleId || errors.file) return
    void upload(vehicleId, file!)
  }

  const vehicleErrorId = `${id}-vehicle-error`
  const fileErrorId = `${id}-file-error`
  const fileStatusId = `${id}-file-status`
  const fileDescribedBy = [fileStatusId, fieldErrors.file && fileErrorId].filter(Boolean).join(' ')
  const pickerProps = {
    onChange: chooseFile,
    disabled: busy,
    'aria-invalid': Boolean(fieldErrors.file),
    'aria-describedby': fileDescribedBy,
    className: 'sr-only',
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid max-w-xl gap-6">
      <fieldset
        aria-invalid={Boolean(fieldErrors.vehicleId)}
        aria-describedby={fieldErrors.vehicleId ? vehicleErrorId : undefined}
      >
        <legend className="mb-2 text-sm font-medium">Vehicle</legend>
        <div className="grid grid-cols-2 gap-3">
          {vehicles.map((vehicle) => (
            <label
              key={vehicle.id}
              className="relative cursor-pointer overflow-hidden rounded-md border border-field-line bg-surface has-checked:border-brand has-checked:bg-brand-soft has-checked:ring-2 has-checked:ring-brand has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 has-disabled:cursor-default"
            >
              <input
                type="radio"
                name={`${id}-vehicle`}
                value={vehicle.id}
                checked={vehicleId === String(vehicle.id)}
                onChange={(e) => {
                  setVehicleId(e.target.value)
                  setFieldErrors((f) => ({ ...f, vehicleId: undefined }))
                }}
                disabled={busy}
                className="peer sr-only"
              />
              <VehiclePhoto name={vehicle.name} className="aspect-[16/10]" />
              <CircleCheck
                className="absolute top-2 right-2 hidden size-6 rounded-full bg-brand text-brand-ink peer-checked:block"
                aria-hidden
              />
              <span className="block px-3 py-2.5 text-sm leading-tight font-semibold">{vehicle.name}</span>
            </label>
          ))}
        </div>
        <FieldError id={vehicleErrorId} message={fieldErrors.vehicleId} />
      </fieldset>

      <div>
        <p className="mb-2 text-sm font-medium">Receipt</p>
        {file ? (
          <div className="flex items-center gap-3 rounded-md border border-line bg-surface p-2.5">
            <span className="grid h-16 w-12 shrink-0 place-items-center overflow-hidden rounded-sm border border-line-strong bg-surface-2">
              {previewUrl ? (
                <img src={previewUrl} alt="Selected receipt" className="size-full object-cover" />
              ) : (
                <FileText className="size-5 text-ink-3" aria-hidden />
              )}
            </span>
            <p id={fileStatusId} className="min-w-0 flex-1 text-sm break-words">
              <span className="sr-only">Selected: </span>
              {file.name}
            </p>
            <label className={cn(pickerClass, 'h-11 px-4 text-sm')}>
              {/* The buttons that had focus are gone, so focus moves here. */}
              <input type="file" accept="image/*,application/pdf" autoFocus {...pickerProps} />
              Replace
            </label>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className={pickerClass}>
                <input type="file" accept="image/*" capture="environment" {...pickerProps} />
                <Camera aria-hidden />
                Take photo
              </label>
              <label className={pickerClass}>
                <input type="file" accept="image/*,application/pdf" {...pickerProps} />
                <FileUp aria-hidden />
                Choose file
              </label>
            </div>
            <p id={fileStatusId} className="mt-2 text-sm text-ink-3">
              Photo or PDF, up to 10 MB.
            </p>
          </>
        )}
        <FieldError id={fileErrorId} message={fieldErrors.file} />
      </div>

      <PageActionBar>
        <FieldError message={formError} />
        <Button type="submit" size="lg" disabled={busy} className="w-full">
          <ScanText aria-hidden />
          {phase === 'idle' ? 'Upload and read' : PHASE_LABELS[phase]}
        </Button>
        {busy && (
          <p role="status" className="sr-only">
            {PHASE_LABELS[phase]}
          </p>
        )}
      </PageActionBar>
    </form>
  )
}

export function ReceiptUploadPage() {
  return (
    <PageShell<VehiclesResponse>
      url="/api/vehicles"
      loadingText="Loading vehicles..."
      errorText="Couldn't load your vehicles."
    >
      {(data) => (
        <>
          <h1 className="mb-6 text-[26px] font-bold">Add receipt</h1>
          <ReceiptUploadForm vehicles={data.vehicles} />
        </>
      )}
    </PageShell>
  )
}
