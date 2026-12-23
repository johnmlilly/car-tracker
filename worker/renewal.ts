import type { RenewalKind } from '../shared/api'
import { monthEnd, RENEWAL_KINDS } from '../shared/renewals'
import { isIsoDate } from '../shared/schedule'
import { checkFile, type UploadedFile } from './receipt'
import { AMOUNT_MESSAGE, parseCents } from './validate'

export interface RenewalInput {
  kind: RenewalKind
  expiresOn: string
  costCents: number | null
  upload: UploadedFile | null
}

export type RenewalParseResult =
  { ok: true; value: RenewalInput } | { ok: false; fields: Record<string, string> }

function parseExpires(kind: RenewalKind, value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (kind === 'inspection') return monthEnd(value)
  return isIsoDate(value) ? value : null
}

/** Multipart values are text: blank is null, and only plain digits become a number. */
function parseCostField(value: unknown): number | null | undefined {
  if (value === undefined || value === '') return null
  return typeof value === 'string' && /^\d+$/.test(value) ? parseCents(Number(value)) : undefined
}

/** Validates a parsed multipart body. The route checks the date against the current one. */
export async function parseRenewalInput(body: Record<string, unknown>): Promise<RenewalParseResult> {
  const fields: Record<string, string> = {}

  const kind = RENEWAL_KINDS.find((k) => k === body.kind)
  let expiresOn: string | null = null
  if (kind === undefined) {
    fields.kind = 'Choose what to renew.'
  } else {
    expiresOn = parseExpires(kind, body.expires)
    if (expiresOn === null) {
      fields.expires = kind === 'inspection' ? 'Enter a valid month.' : 'Enter a valid date.'
    }
  }

  const costCents = parseCostField(body.costCents)
  if (costCents === undefined) fields.costCents = AMOUNT_MESSAGE

  const { file } = body
  const noFile = file === undefined || file === '' || (file instanceof File && file.size === 0)
  const upload = noFile ? null : await checkFile(file)
  if (upload && 'error' in upload) {
    fields.file = upload.error
    return { ok: false, fields }
  }

  if (kind === undefined || expiresOn === null || costCents === undefined) return { ok: false, fields }
  return { ok: true, value: { kind, expiresOn, costCents, upload } }
}
