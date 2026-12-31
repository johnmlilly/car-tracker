import { describe, expect, it } from 'vitest'
import app from './index'

const base64url = (value: string) => Buffer.from(value).toString('base64url')
const token = (payload: object) => `${base64url('{"alg":"RS256"}')}.${base64url(JSON.stringify(payload))}.signature`

const SERVICE = token({ type: 'app', sub: '', common_name: 'abc123.access' })
// The name makes the encoded payload use the characters where base64url and base64 differ.
const OWNER = token({ type: 'app', sub: 'user-1', email: 'owner@example.com', name: '???>>>ÿÿ' })

const request = (path: string, method: string, assertion?: string) =>
  app.request(
    path,
    { method, headers: assertion === undefined ? {} : { 'Cf-Access-Jwt-Assertion': assertion } },
    { DB: {} as D1Database },
  )

const WRITES = [
  ['POST', '/api/vehicles/1/service-records'],
  ['PUT', '/api/schedule-items/1/baseline'],
  ['DELETE', '/api/service-records/1'],
  ['PATCH', '/api/anything'],
]

describe('read-only service tokens', () => {
  it.each(['GET', 'HEAD'])('lets a service token %s', async (method) => {
    expect((await request('/api/health', method, SERVICE)).status).toBe(200)
  })

  it.each(WRITES)('blocks a service token on %s %s', async (method, path) => {
    const res = await request(path, method, SERVICE)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: { message: 'This token can only read' } })
  })

  it.each(['', 'nonsense', 'a.b.c', `a.${base64url('null')}.c`])(
    'blocks a write when the assertion is unreadable: "%s"',
    async (assertion) => {
      expect((await request('/api/service-records/0', 'DELETE', assertion)).status).toBe(403)
    },
  )

  it.each([
    ['the owner', OWNER],
    ['local dev, with no assertion', undefined],
  ])('lets %s reach the write routes', async (_who, assertion) => {
    // Each route's own answer to bad input proves the request got past the check.
    expect((await request('/api/vehicles/1/service-records', 'POST', assertion)).status).toBe(400)
    expect((await request('/api/schedule-items/1/baseline', 'PUT', assertion)).status).toBe(400)
    expect((await request('/api/service-records/0', 'DELETE', assertion)).status).toBe(404)
  })
})
