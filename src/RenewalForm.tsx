import { Check, ExternalLink, Paperclip } from 'lucide-react'
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import type { RenewalEntry, RenewalKind, RenewalView } from '../shared/api'
import { formatCents, parseDollarsToCents } from '../shared/money'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { ApiError, apiRequest } from './api'
import { ConfirmDelete } from './ConfirmDelete'
import { formatExpiration } from './format'
import { FieldError, FormActions } from './FormBits'
import { classifyFile, prepareReceipt, PrepareError } from './receiptFile'

type Field = 'expires' | 'costCents' | 'file'
type Fields = Partial<Record<Field, string>>

interface RenewalFormProps {
  renewal: RenewalView
  vehicleId: number
  onSavingChange: (saving: boolean) => void
  onSaved: () => void
  onCancel: () => void
  onDeleted: () => void
}

function SavedEntries({ renewal, onDeleted }: { renewal: RenewalView; onDeleted: () => void }) {
  const { kind, current, history } = renewal
  if (!current) return null
  return (
    <>
      <h3 className="mt-2 text-[13px] font-bold text-ink-2">Saved dates</h3>
      <ul className="divide-y divide-line text-sm">
        {[current, ...history].map((entry) => {
          const date = formatExpiration(kind, entry.expiresOn)
          return (
            <ConfirmDelete
              key={entry.id}
              url={`/api/renewals/${entry.id}`}
              label={`${kind} date ${date}`}
              onDeleted={onDeleted}
            >
              <span>{date}</span>
              <span className="text-ink-3">
                {entry === current && ' · current'}
                {entry.costCents !== null && ` · ${formatCents(entry.costCents)}`}
              </span>
              {entry.hasFile && (
                <a
                  href={`/api/renewals/${entry.id}/file`}
                  target="_blank"
                  rel="noopener"
                  aria-label={`View file for ${kind} date ${date}, opens in a new tab`}
                  className="mt-0.5 flex w-fit items-center gap-1 font-semibold text-brand-text hover:underline"
                >
                  View file
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              )}
            </ConfirmDelete>
          )
        })}
      </ul>
    </>
  )
}

/** Browsers without a month picker show a text box, so the format is checked here too. */
function isFilledIn(kind: RenewalKind, value: string): boolean {
  return kind === 'inspection' ? /^\d{4}-(0[1-9]|1[0-2])$/.test(value) : value !== ''
}

export function RenewalForm({
  renewal,
  vehicleId,
  onSavingChange,
  onSaved,
  onCancel,
  onDeleted,
}: RenewalFormProps) {
  const { kind } = renewal
  const id = useId()
  const [expires, setExpires] = useState('')
  const [cost, setCost] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Fields>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const expiresRef = useRef<HTMLInputElement>(null)

  const clearError = (field: Field) => setFieldErrors((f) => ({ ...f, [field]: undefined }))
  const errorId = (field: Field) => `${id}-${field}-error`
  const invalidProps = (field: Field) => ({
    'aria-invalid': Boolean(fieldErrors[field]),
    'aria-describedby': fieldErrors[field] ? errorId(field) : undefined,
  })

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    const result = classifyFile(chosen)
    const error = 'error' in result ? result.error : undefined
    setFile(error ? null : chosen)
    setFieldErrors((f) => ({ ...f, file: error }))
  }

  function showFailure(err: unknown) {
    if (err instanceof PrepareError) {
      setFieldErrors({ file: err.message })
    } else if (err instanceof ApiError && err.status === 413) {
      setFieldErrors({ file: err.message })
    } else if (err instanceof ApiError && err.status === 400 && err.fields) {
      setFieldErrors(err.fields)
    } else {
      console.error(err)
      setFormError("Couldn't save. Check your connection and try again.")
    }
  }

  async function save(costCents: number | null) {
    setSaving(true)
    onSavingChange(true)
    setFormError(null)
    try {
      const form = new FormData()
      form.set('kind', kind)
      form.set('expires', expires)
      if (costCents !== null) form.set('costCents', String(costCents))
      if (file) form.set('file', await prepareReceipt(file))
      await apiRequest<RenewalEntry>(`/api/vehicles/${vehicleId}/renewals`, { method: 'POST', body: form })
    } catch (err) {
      showFailure(err)
      return
    } finally {
      setSaving(false)
      onSavingChange(false)
    }
    onSaved()
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const errors: Fields = {}
    if (expiresRef.current?.validity.badInput || !isFilledIn(kind, expires)) {
      errors.expires = kind === 'inspection' ? 'Enter a valid month.' : 'Enter a valid date.'
    }
    const costCents = cost.trim() === '' ? null : parseDollarsToCents(cost)
    if (costCents === null && cost.trim() !== '') {
      errors.costCents = 'Enter dollars and cents, like 49.99.'
    }
    setFieldErrors(errors)
    if (errors.expires || errors.costCents) return
    void save(costCents)
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <fieldset disabled={saving} className="grid min-w-0 gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-expires`}>
            {kind === 'inspection' ? 'Expiration month' : 'Expiration date'}
          </Label>
          <Input
            id={`${id}-expires`}
            ref={expiresRef}
            type={kind === 'inspection' ? 'month' : 'date'}
            placeholder={kind === 'inspection' ? 'YYYY-MM' : undefined}
            value={expires}
            onChange={(e) => {
              setExpires(e.target.value)
              clearError('expires')
            }}
            {...invalidProps('expires')}
          />
          <FieldError id={errorId('expires')} message={fieldErrors.expires} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-cost`}>Cost $ (optional)</Label>
          <Input
            id={`${id}-cost`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={cost}
            onChange={(e) => {
              setCost(e.target.value)
              clearError('costCents')
            }}
            {...invalidProps('costCents')}
          />
          <FieldError id={errorId('costCents')} message={fieldErrors.costCents} />
        </div>
        <div className="grid gap-1.5">
          <p className="text-sm font-medium">Photo or PDF (optional)</p>
          <div className="flex items-center gap-2">
            <label
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'relative cursor-pointer has-disabled:pointer-events-none has-disabled:opacity-50 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
              )}
            >
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={chooseFile}
                className="sr-only"
                aria-invalid={Boolean(fieldErrors.file)}
                aria-describedby={cn(`${id}-file-status`, fieldErrors.file && errorId('file'))}
              />
              <Paperclip aria-hidden />
              {file ? 'Change photo or PDF' : 'Add photo or PDF'}
            </label>
            {file && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setFile(null)
                  clearError('file')
                }}
              >
                Remove
              </Button>
            )}
          </div>
          <p id={`${id}-file-status`} className="text-sm break-words text-ink-3">
            {file ? `Selected: ${file.name}` : 'No file selected.'}
          </p>
          <FieldError id={errorId('file')} message={fieldErrors.file} />
        </div>
        <SavedEntries renewal={renewal} onDeleted={onDeleted} />
        <FieldError message={formError} />
        <FormActions>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit">
            <Check aria-hidden />
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </FormActions>
      </fieldset>
    </form>
  )
}
