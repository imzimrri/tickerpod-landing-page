// Vercel function: start a signup. It does NOT add anyone to the list; it sends
// a confirmation email. The person is added only after clicking the link
// (see api/confirm.js), so fake or mistyped addresses never reach the list.
//
// Vercel environment variables (never in code):
//   RESEND_API_KEY   Resend API key
//   SIGNUP_SECRET    long random string used to sign confirmation links
//   CONFIRM_FROM     (optional) sender, e.g. "TickerPod <hello@tickerpod.ai>"
//   SITE_URL         (optional) base address for emailed links; defaults to the live site
//                    (previews use their own address from VERCEL_URL)
import { makeToken } from './_token.js'
import { checkEmailDomain } from './_email-checks.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const NAME_PATTERN = /^[\p{L}\p{M}' .-]+$/u
const MAX_NAME_LENGTH = 50
const MAX_EMAIL_LENGTH = 254
const MIN_FILL_MS = 2000
const OK_MESSAGE = 'Almost done! Check your email and click the link to confirm your signup.'

function reply(res, status, message) {
  res.status(status).json({ message })
}

export function createHandler({ checkDomain = checkEmailDomain, now = () => Date.now() } = {}) {
  return async function handler(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return reply(res, 405, 'Method not allowed.')
    }

    // Only accept signups that come from our own pages.
    const origin = req.headers?.origin
    if (!isAllowedOrigin(origin)) return reply(res, 403, 'Signups are only accepted from tickerpod.ai.')

    const body = typeof req.body === 'string' ? safeParse(req.body) : req.body ?? {}
    const email = String(body.email ?? '').trim().toLowerCase()
    const firstName = String(body.firstName ?? '').trim()

    // Bot traps. Pretend it worked so bots do not learn what to change:
    // a hidden field people never fill in, and forms sent faster than anyone can type.
    if (body.company) return reply(res, 200, OK_MESSAGE)
    if (typeof body.elapsedMs !== 'number' || body.elapsedMs < MIN_FILL_MS) return reply(res, 200, OK_MESSAGE)

    if (firstName.length > MAX_NAME_LENGTH || (firstName && !NAME_PATTERN.test(firstName))) {
      return reply(res, 400, 'Please use only letters in your name (50 characters at most).')
    }
    if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
      return reply(res, 400, 'Please enter a valid email address.')
    }

    const domainProblem = await checkDomain(email)
    if (domainProblem) return reply(res, 400, domainProblem)

    const apiKey = process.env.RESEND_API_KEY
    const secret = process.env.SIGNUP_SECRET
    if (!apiKey || !secret) {
      console.error('[subscribe] RESEND_API_KEY or SIGNUP_SECRET is not set')
      return reply(res, 500, 'Signups are unavailable right now. Please try again later.')
    }

    const token = makeToken({ email, firstName }, secret, now())
    const link = `${siteBase()}/api/confirm?token=${encodeURIComponent(token)}`
    // A fixed greeting: the typed name goes to an address nobody has verified yet,
    // so it must not appear in an email we send from our domain.

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': 'tickerpod-site/1.0',
        },
        body: JSON.stringify({
          from: process.env.CONFIRM_FROM || 'TickerPod <hello@tickerpod.ai>',
          to: [email],
          subject: 'Confirm your TickerPod signup',
          text: `Hi,\n\nTap this link to confirm your email and join the TickerPod waitlist:\n${link}\n\nThe link works for 24 hours. If you did not sign up, you can ignore this email.`,
          html: `<p>Hi,</p><p>Tap the button to confirm your email and join the TickerPod waitlist.</p><p><a href="${escapeHtml(link)}" style="display:inline-block;background:#000;color:#fff;padding:12px 20px;font-weight:bold;text-decoration:none">Confirm my email</a></p><p>The link works for 24 hours. If you did not sign up, you can ignore this email.</p>`,
        }),
      })
      if (response.ok) return reply(res, 200, OK_MESSAGE)

      const detail = await response.text()
      console.error('[subscribe] Resend responded', response.status, detail.slice(0, 300))
      if (response.status === 429) return reply(res, 429, 'Too many signups right now. Please try again in a minute.')
      return reply(res, 502, 'We could not send your confirmation email. Please try again.')
    } catch (error) {
      console.error('[subscribe] request failed', error)
      return reply(res, 502, 'We could not send your confirmation email. Please try again.')
    }
  }
}

export default createHandler()

// The address used in emailed links. Fixed on the server: the live site, or this
// preview deployment's own address (set by Vercel, not by the request).
function siteBase() {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '')
  if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return 'https://tickerpod.ai'
}

function isAllowedOrigin(origin) {
  if (!origin) return false
  try {
    const { protocol, hostname } = new URL(origin)
    if (protocol !== 'https:') return false
    return (
      hostname === 'tickerpod.ai' ||
      hostname === 'www.tickerpod.ai' ||
      hostname === 'tickerpod-landing-page.vercel.app' ||
      // this project's own preview deployments only, not anyone's *.vercel.app
      /^tickerpod-landing-page-[a-z0-9-]+-zimrrigudino-4250s-projects\.vercel\.app$/.test(hostname)
    )
  } catch {
    return false
  }
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

function safeParse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}
