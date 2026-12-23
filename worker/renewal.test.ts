import { describe, expect, it } from 'vitest'
import { MAX_CENTS } from '../shared/money'
import { FILE_MESSAGES } from './receipt'
import { parseRenewalInput } from './renewal'
import { AMOUNT_MESSAGE } from './validate'

const PDF = new File(['%PDF-1.7\n'], 'x.pdf')
const registration = { kind: 'registration', expires: '2027-06-14' }

describe('parseRenewalInput', () => {
  it('accepts a date alone, with blank or missing options', async () => {
    const value = { kind: 'registration', expiresOn: '2027-06-14', costCents: null, upload: null }
    expect(await parseRenewalInput(registration)).toEqual({ ok: true, value })
    for (const file of ['', new File([], 'empty')]) {
      expect(await parseRenewalInput({ ...registration, costCents: '', file })).toEqual({ ok: true, value })
    }
  })

  it('stores inspection as the month end, and accepts past dates', async () => {
    expect(await parseRenewalInput({ kind: 'inspection', expires: '2020-02' })).toMatchObject({
      ok: true,
      value: { expiresOn: '2020-02-29' },
    })
  })

  it('accepts a cost and a file', async () => {
    expect(await parseRenewalInput({ ...registration, costCents: '4075', file: PDF })).toEqual({
      ok: true,
      value: {
        kind: 'registration',
        expiresOn: '2027-06-14',
        costCents: 4075,
        upload: { file: PDF, contentType: 'application/pdf' },
      },
    })
  })

  it.each([undefined, '', 'emissions'])('rejects kind %s', async (kind) => {
    expect(await parseRenewalInput({ ...registration, kind })).toEqual({
      ok: false,
      fields: { kind: 'Choose what to renew.' },
    })
  })

  it.each([
    ['registration', undefined, 'Enter a valid date.'],
    ['registration', '2027-02-30', 'Enter a valid date.'],
    ['registration', '2027-06', 'Enter a valid date.'],
    ['inspection', '2027-06-30', 'Enter a valid month.'],
    ['inspection', '2027-13', 'Enter a valid month.'],
  ])('rejects %s expiring %s', async (kind, expires, message) => {
    expect(await parseRenewalInput({ kind, expires })).toEqual({ ok: false, fields: { expires: message } })
  })

  it.each(['-1', '12.50', '1e3', 'x', ' ', String(MAX_CENTS + 1)])('rejects cost %s', async (costCents) => {
    expect(await parseRenewalInput({ ...registration, costCents })).toEqual({
      ok: false,
      fields: { costCents: AMOUNT_MESSAGE },
    })
  })

  it('reports every bad field together', async () => {
    expect(
      await parseRenewalInput({ kind: 'registration', expires: 'x', costCents: 'x', file: new File(['hello'], 'a') }),
    ).toEqual({
      ok: false,
      fields: { expires: 'Enter a valid date.', costCents: AMOUNT_MESSAGE, file: FILE_MESSAGES.type },
    })
  })
})
