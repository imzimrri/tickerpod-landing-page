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

// Says why a token is not valid: { ok: true, email, firstName } or { ok: false, reason }.
// Reasons: missing, no-secret, malformed, bad-signature, bad-payload, expired.
export function inspectToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || !token) return { ok: false, reason: 'missing' }
  if (!secret) return { ok: false, reason: 'no-secret' }
  const [payload, signature, extra] = token.split('.')
  if (!payload || !signature || extra !== undefined) return { ok: false, reason: 'malformed' }
  const expected = Buffer.from(sign(payload, secret))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: 'bad-signature' }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof data.e !== 'string' || typeof data.x !== 'number') return { ok: false, reason: 'bad-payload' }
    if (data.x < now) return { ok: false, reason: 'expired' }
    return { ok: true, email: data.e, firstName: typeof data.n === 'string' ? data.n : '' }
  } catch {
    return { ok: false, reason: 'bad-payload' }
  }
}

// Returns { email, firstName } or null when the token is forged, damaged or expired.
export function readToken(token, secret, now = Date.now()) {
  const result = inspectToken(token, secret, now)
  return result.ok ? { email: result.email, firstName: result.firstName } : null
}
