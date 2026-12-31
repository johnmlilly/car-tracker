export interface Connection {
  /** The app's https origin, without a trailing slash. */
  origin: string
  clientId: string
  clientSecret: string
}

/** Checks the settings. Returns a message naming the first one that needs fixing. */
export function checkConnection(input: {
  appUrl: string
  clientId: string
  clientSecret: string | null
}): Connection | string {
  let url: URL
  try {
    url = new URL(input.appUrl.trim())
  } catch {
    return 'Add the app URL, starting with https://.'
  }
  if (url.protocol !== 'https:') return 'The app URL must start with https://.'
  const clientId = input.clientId.trim()
  if (!clientId) return 'Add the client ID.'
  const clientSecret = input.clientSecret?.trim()
  if (!clientSecret) return 'Add the client secret on this device.'
  return { origin: url.origin, clientId, clientSecret }
}

/** Why fresh data couldn't be read. */
export type Problem = 'offline' | 'server' | 'rejected'

/** Data with the time it was read, or null when there is none to show. */
export type Reading<T> =
  | { data: T; readAt: number; problem: Problem | null }
  | { data: null; problem: Problem | null }

export type Read = <T>(path: string) => Promise<Reading<T>>

export interface Client {
  /** Fresh data, falling back to the saved copy. */
  read: Read
  /** The saved copy only. */
  readSaved: Read
}

interface ClientDeps {
  request: (url: string, headers: Record<string, string>) => Promise<{ status: number; text: string }>
  storage: { load: (key: string) => unknown; save: (key: string, value: unknown) => void }
}

const TIMEOUT_MS = 20_000

function timeout(): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out')), TIMEOUT_MS))
}

function parseObject(text: string): object | null {
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

/** Access can answer a bad token with a login page and status 200, so a body that isn't JSON is a rejection. */
export function classifyResponse(status: number, text: string): { data: object } | { problem: Problem } {
  // Checked first because Cloudflare's own error pages are HTML.
  if (status >= 500) return { problem: 'server' }
  const data = parseObject(text)
  if (data === null || status === 401 || status === 403) return { problem: 'rejected' }
  return status >= 200 && status < 300 ? { data } : { problem: 'server' }
}

export function createClient(connection: Connection, { request, storage }: ClientDeps): Client {
  const inFlight = new Map<string, Promise<Reading<unknown>>>()

  function saved(url: string): { data: unknown; readAt: number } | null {
    const value = storage.load(`car-tracker:${url}`)
    return typeof value === 'object' && value !== null && 'data' in value && 'readAt' in value
      ? { data: value.data, readAt: Number(value.readAt) }
      : null
  }

  function fallBack(url: string, problem: Problem | null): Reading<unknown> {
    const copy = saved(url)
    return copy ? { ...copy, problem } : { data: null, problem }
  }

  async function fetchFresh(url: string): Promise<Reading<unknown>> {
    let response: { status: number; text: string }
    try {
      response = await Promise.race([
        request(url, {
          'CF-Access-Client-Id': connection.clientId,
          'CF-Access-Client-Secret': connection.clientSecret,
        }),
        timeout(),
      ])
    } catch {
      return fallBack(url, 'offline')
    }
    const result = classifyResponse(response.status, response.text)
    if ('problem' in result) return fallBack(url, result.problem)
    const copy = { data: result.data, readAt: Date.now() }
    try {
      storage.save(`car-tracker:${url}`, copy)
    } catch {
      // Storage can be full. The fresh data still shows.
    }
    return { ...copy, problem: null }
  }

  return {
    read: <T>(path: string) => {
      const url = connection.origin + path
      let reading = inFlight.get(url)
      if (!reading) {
        reading = fetchFresh(url).finally(() => inFlight.delete(url))
        inFlight.set(url, reading)
      }
      return reading as Promise<Reading<T>>
    },
    readSaved: async <T>(path: string) => fallBack(connection.origin + path, null) as Reading<T>,
  }
}
