// Vercel function: add a signup to the Resend contact list.
// Secrets come from Vercel environment variables, never from this file:
//   RESEND_API_KEY      Resend API key
//   RESEND_SEGMENT_ID   (optional) id of the segment to add contacts to

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const NAME_PATTERN = /^[\p{L}\p{M}' .-]+$/u
const MAX_NAME_LENGTH = 50
const MAX_EMAIL_LENGTH = 254
const MIN_FILL_MS = 2000

function reply(res, status, message) {
  res.status(status).json({ message })
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return reply(res, 405, 'Method not allowed.')
  }

  // Only accept signups that come from our own pages (a light check against
  // other sites or scripts posting here; real abuse protection is a Vercel
  // firewall rate limit and, later, double opt-in).
  if (!isAllowedOrigin(req.headers?.origin)) return reply(res, 403, 'Signups are only accepted from tickerpod.ai.')

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body ?? {}
  const email = String(body.email ?? '').trim().toLowerCase()
  const firstName = String(body.firstName ?? '').trim()

  // Bot traps. Pretend it worked so bots do not learn what to change:
  // 1) a hidden field real people never fill in;
  // 2) forms submitted faster than a person can type (under 2 seconds).
  if (body.company) return reply(res, 200, "You're on the list!")
  if (typeof body.elapsedMs !== 'number' || body.elapsedMs < MIN_FILL_MS) return reply(res, 200, "You're on the list!")

  // Length and content caps. Names are letters, spaces, apostrophes, dots and hyphens only.
  if (firstName.length > MAX_NAME_LENGTH || (firstName && !NAME_PATTERN.test(firstName))) {
    return reply(res, 400, 'Please use only letters in your name (50 characters at most).')
  }

  if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return reply(res, 400, 'Please enter a valid email address.')
  }

  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.error('[subscribe] RESEND_API_KEY is not set')
    return reply(res, 500, 'Signups are unavailable right now. Please try again later.')
  }

  // Never send `unsubscribed`: new contacts default to subscribed, and an
  // existing contact who opted out must stay opted out.
  const contact = { email }
  if (firstName) contact.first_name = firstName
  if (process.env.RESEND_SEGMENT_ID) contact.segments = [{ id: process.env.RESEND_SEGMENT_ID }]

  try {
    const response = await fetch('https://api.resend.com/contacts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'tickerpod-site/1.0',
      },
      body: JSON.stringify(contact),
    })

    if (response.ok) return reply(res, 200, "You're on the list!")

    const detail = await response.text()
    console.error('[subscribe] Resend responded', response.status, detail.slice(0, 300))

    // Do not reveal whether an address is already subscribed.
    if (response.status === 409) return reply(res, 200, "You're on the list!")
    if (response.status === 429) return reply(res, 429, 'Too many signups right now. Please try again in a minute.')
    return reply(res, 502, 'We could not save your signup. Please try again.')
  } catch (error) {
    console.error('[subscribe] request failed', error)
    return reply(res, 502, 'We could not save your signup. Please try again.')
  }
}

function isAllowedOrigin(origin) {
  if (!origin) return false
  try {
    const { protocol, hostname } = new URL(origin)
    if (protocol !== 'https:') return false
    return hostname === 'tickerpod.ai' || hostname === 'www.tickerpod.ai' || hostname.endsWith('.vercel.app')
  } catch {
    return false
  }
}

function safeParse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}
