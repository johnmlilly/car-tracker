import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkConnection, classifyResponse, createClient } from './client'

describe('checkConnection', () => {
  const good = { appUrl: 'https://cars.example.com', clientId: 'id', clientSecret: 'secret' }

  it('keeps only the origin and trims pasted values', () => {
    expect(
      checkConnection({ appUrl: ' https://cars.example.com/vehicles/1?x=1 ', clientId: ' id ', clientSecret: 'secret\n' }),
    ).toEqual({ origin: 'https://cars.example.com', clientId: 'id', clientSecret: 'secret' })
  })

  it.each([
    [{ appUrl: '' }, 'Add the app URL'],
    [{ appUrl: 'cars.example.com' }, 'Add the app URL'],
    [{ appUrl: 'http://cars.example.com' }, 'must start with https://'],
    [{ clientId: ' ' }, 'Add the client ID'],
    [{ clientSecret: null }, 'Add the client secret'],
    [{ clientSecret: '' }, 'Add the client secret'],
  ])('names what is missing for %j', (change, message) => {
    expect(checkConnection({ ...good, ...change })).toContain(message)
  })
})

describe('classifyResponse', () => {
  it('returns JSON from a success', () => {
    expect(classifyResponse(200, '{"a":1}')).toEqual({ data: { a: 1 } })
  })

  it.each([
    [200, '<html>Sign in</html>', 'rejected'],
    [200, '', 'rejected'],
    [200, 'null', 'rejected'],
    [401, '{}', 'rejected'],
    [403, '{"error":{}}', 'rejected'],
    [403, '<html>Forbidden</html>', 'rejected'],
    [404, '{"error":{}}', 'server'],
    [429, '{}', 'server'],
    [500, '{"error":{}}', 'server'],
    [502, '<html>Bad gateway</html>', 'server'],
  ])('reads %i %s as %s', (status, text, problem) => {
    expect(classifyResponse(status, text)).toEqual({ problem })
  })
})

describe('createClient', () => {
  const connection = { origin: 'https://cars.example.com', clientId: 'id', clientSecret: 'top-secret' }
  const NOW = Date.UTC(2026, 0, 2)
  let store: Map<string, unknown>
  const request = vi.fn<(url: string, headers: Record<string, string>) => Promise<{ status: number; text: string }>>()
  const client = () =>
    createClient(connection, {
      request,
      storage: { load: (key) => store.get(key) ?? null, save: (key, value) => void store.set(key, value) },
    })

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW })
    store = new Map()
    request.mockReset().mockResolvedValue({ status: 200, text: '{"a":1}' })
  })
  afterEach(() => vi.useRealTimers())

  it('sends the token to the app and returns fresh data', async () => {
    expect(await client().read('/api/vehicles')).toEqual({ data: { a: 1 }, readAt: NOW, problem: null })
    expect(request).toHaveBeenCalledWith('https://cars.example.com/api/vehicles', {
      'CF-Access-Client-Id': 'id',
      'CF-Access-Client-Secret': 'top-secret',
    })
  })

  it('keeps the token out of the saved copy', async () => {
    await client().read('/api/vehicles')
    expect(store.size).toBe(1)
    expect(JSON.stringify([...store])).not.toContain('top-secret')
  })

  it.each([
    ['offline', () => Promise.reject(new Error('no network'))],
    ['server', () => Promise.resolve({ status: 502, text: '<html>' })],
    ['rejected', () => Promise.resolve({ status: 200, text: '<html>' })],
  ])('falls back to the saved copy and its time when %s', async (problem, answer) => {
    const c = client()
    await c.read('/api/vehicles')
    vi.setSystemTime(NOW + 60_000)
    request.mockImplementation(answer)
    expect(await c.read('/api/vehicles')).toEqual({ data: { a: 1 }, readAt: NOW, problem })
    expect(await c.read('/api/vehicles/1')).toEqual({ data: null, problem })
  })

  it('counts no answer in 20 seconds as offline', async () => {
    request.mockReturnValue(new Promise(() => {}))
    const reading = client().read('/api/vehicles')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await reading).toEqual({ data: null, problem: 'offline' })
  })

  it('shares one request between blocks, then asks again on the next read', async () => {
    const c = client()
    await Promise.all([c.read('/api/vehicles'), c.read('/api/vehicles')])
    expect(request).toHaveBeenCalledTimes(1)
    await c.read('/api/vehicles')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('still returns fresh data when it cannot be saved', async () => {
    const c = createClient(connection, {
      request,
      storage: {
        load: () => null,
        save: () => {
          throw new Error('quota')
        },
      },
    })
    expect(await c.read('/api/vehicles')).toMatchObject({ data: { a: 1 }, problem: null })
  })

  it('reads the saved copy without a request', async () => {
    const c = client()
    expect(await c.readSaved('/api/vehicles')).toEqual({ data: null, problem: null })
    await c.read('/api/vehicles')
    request.mockClear()
    expect(await c.readSaved('/api/vehicles')).toEqual({ data: { a: 1 }, readAt: NOW, problem: null })
    expect(request).not.toHaveBeenCalled()
  })
})
