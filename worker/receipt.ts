import { MAX_RECEIPT_BYTES, type ReceiptContentType, type ReceiptVehicleInput } from '../shared/api'
import { parseId } from './http'

export const FILE_MESSAGES = {
  missing: 'Choose a photo or PDF.',
  type: 'Use a photo or a PDF.',
  size: 'File is larger than 10 MB.',
} as const

export const VEHICLE_MESSAGE = 'Choose a vehicle.'

/** The receipt type from the file's leading bytes, or null for anything else. */
export function sniffReceiptType(bytes: Uint8Array): ReceiptContentType | null {
  const startsWith = (prefix: number[], at = 0) => prefix.every((b, i) => bytes[at + i] === b)
  const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))
  if (startsWith(ascii('RIFF')) && startsWith(ascii('WEBP'), 8)) return 'image/webp'
  if (startsWith([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(ascii('%PDF-'))) return 'application/pdf'
  return null
}

/** Leaves room for multipart boundaries and the other form fields. */
export const MAX_BODY_BYTES = MAX_RECEIPT_BYTES + 64 * 1024

export const EXTENSIONS = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'application/pdf': 'pdf',
} as const

export interface UploadedFile {
  file: File
  contentType: ReceiptContentType
}

/** Checks an uploaded file's size and leading bytes; returns a message when it is unusable. */
export async function checkFile(value: unknown): Promise<UploadedFile | { error: string }> {
  if (!(value instanceof File) || value.size === 0) return { error: FILE_MESSAGES.missing }
  if (value.size > MAX_RECEIPT_BYTES) return { error: FILE_MESSAGES.size }
  const contentType = sniffReceiptType(new Uint8Array(await value.slice(0, 12).arrayBuffer()))
  return contentType === null ? { error: FILE_MESSAGES.type } : { file: value, contentType }
}

/**
 * Uploaded bytes are untrusted: never let the browser sniff them into HTML,
 * and sandbox images so nothing runs from them on the app's origin. PDFs skip
 * the sandbox (owner decision 2026-11-11) because browsers refuse to render a
 * sandboxed PDF in the review page's iframe; their bytes were checked to start
 * with %PDF- at upload and nosniff keeps them rendered as PDF.
 */
export function fileHeaders(contentType: ReceiptContentType): Record<string, string> {
  return {
    'Content-Type': contentType,
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    ...(contentType === 'application/pdf' ? {} : { 'Content-Security-Policy': 'sandbox' }),
    'Cache-Control': 'private, max-age=3600',
  }
}

export interface ReceiptUpload extends UploadedFile {
  vehicleId: number
}

export type ReceiptParseResult =
  { ok: true; value: ReceiptUpload } | { ok: false; fields: Record<string, string> }

/**
 * Validates a parsed multipart body. The stored type comes from the file's
 * bytes; the declared MIME type and filename are untrusted and ignored.
 */
export async function parseReceiptUpload(
  body: Record<string, unknown>,
): Promise<ReceiptParseResult> {
  const fields: Record<string, string> = {}

  const vehicleId = typeof body.vehicleId === 'string' ? parseId(body.vehicleId) : null
  if (vehicleId === null) fields.vehicleId = VEHICLE_MESSAGE

  const upload = await checkFile(body.file)
  if ('error' in upload) fields.file = upload.error

  if (vehicleId === null || 'error' in upload) return { ok: false, fields }
  return { ok: true, value: { vehicleId, ...upload } }
}

/** Validates the body of a vehicle change. */
export function parseReceiptVehicleInput(
  body: unknown,
): { ok: true; value: ReceiptVehicleInput } | { ok: false; fields: Record<string, string> } {
  const vehicleId =
    typeof body === 'object' && body !== null ? (body as { vehicleId?: unknown }).vehicleId : null
  return typeof vehicleId === 'number' && Number.isSafeInteger(vehicleId) && vehicleId > 0
    ? { ok: true, value: { vehicleId } }
    : { ok: false, fields: { vehicleId: VEHICLE_MESSAGE } }
}
