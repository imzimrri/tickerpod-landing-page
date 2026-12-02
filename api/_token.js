// Signed, expiring confirmation tokens: base64url(payload).base64url(hmac).
// Needs SIGNUP_SECRET (a long random string) in the Vercel environment.
import { createHmac, timingSafeEqual } from 'node:crypto'

const DAY_MS = 24 * 60 * 60 * 1000

function sign(payloadPart, secret) {
  return createHmac('sha256', secret).update(payloadPart).digest('base64url')
}

export function makeToken({ email, firstName }, secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ e: email, n: firstName || '', x: now + DAY_MS })).toString('base64url')
  return `${payload}.${sign(payload, secret)}`
}

// Returns { email, firstName } or null when the token is forged, damaged or expired.
export function readToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || !secret) return null
  const [payload, signature, extra] = token.split('.')
  if (!payload || !signature || extra !== undefined) return null
  const expected = Buffer.from(sign(payload, secret))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof data.e !== 'string' || typeof data.x !== 'number' || data.x < now) return null
    return { email: data.e, firstName: typeof data.n === 'string' ? data.n : '' }
  } catch {
    return null
  }
}
