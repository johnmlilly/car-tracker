import type { MiddlewareHandler } from 'hono'
import type { ErrorResponse } from '../shared/api'

const READ_METHODS = ['GET', 'HEAD']

/** True for a service token, and for an assertion that can't be read. */
function isServiceToken(assertion: string): boolean {
  try {
    const payload = assertion.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return 'common_name' in JSON.parse(atob(payload))
  } catch {
    return true
  }
}

/**
 * Limits Cloudflare Access service tokens to reads. Access has already verified the
 * assertion and this only ever denies, so the signature isn't checked again.
 */
export const readOnlyToken: MiddlewareHandler = async (c, next) => {
  const assertion = c.req.header('Cf-Access-Jwt-Assertion')
  if (assertion !== undefined && !READ_METHODS.includes(c.req.method) && isServiceToken(assertion)) {
    return c.json<ErrorResponse>({ error: { message: 'This token can only read' } }, 403)
  }
  await next()
}
