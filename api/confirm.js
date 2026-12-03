// Vercel function: the link in the confirmation email. A valid, unexpired,
// correctly signed token adds the person to the Resend contact list.
//
// Vercel environment variables: RESEND_API_KEY, SIGNUP_SECRET,
// RESEND_SEGMENT_ID (optional), NOTIFY_EMAIL (optional: get an email for each new
// subscriber), CONFIRM_FROM (optional sender).
import { inspectToken } from './_token.js'

function page(res, status, title, text) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.status(status).send(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;line-height:1.5"><h1>${title}</h1><p>${text}</p><p><a href="/">Back to TickerPod</a></p></body></html>`,
  )
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return page(res, 405, 'Not allowed', 'This page only opens from the link in your email.')
  }

  const apiKey = process.env.RESEND_API_KEY
  const secret = process.env.SIGNUP_SECRET
  if (!apiKey || !secret) {
    console.error('[confirm] RESEND_API_KEY or SIGNUP_SECRET is not set')
    return page(res, 500, 'Something went wrong', 'We could not confirm your signup right now. Please try again later.')
  }

  // Vercel gives req.query; fall back to parsing the address in case it is missing.
  const token = req.query?.token ?? new URL(req.url ?? '', 'https://placeholder.invalid').searchParams.get('token')
  const signup = inspectToken(token, secret)
  if (!signup.ok) {
    // Log the reason only, never the token.
    console.error('[confirm] link rejected:', signup.reason, 'length:', typeof token === 'string' ? token.length : 'none')
    return page(res, 400, 'This link has expired', `The confirmation link is invalid or older than 24 hours. Please sign up again on the home page. <small style="color:#666">(code: ${signup.reason})</small>`)
  }

  // Never send `unsubscribed`: an existing contact who opted out must stay opted out.
  const contact = { email: signup.email }
  if (signup.firstName) contact.first_name = signup.firstName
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
    // Clicking the link twice is fine: an existing contact (409) counts as confirmed.
    if (response.ok || response.status === 409) {
      if (response.ok) await notifyOwner(apiKey, signup)
      return page(res, 200, "You're confirmed!", "Thanks for joining the TickerPod waitlist. We'll be in touch.")
    }
    console.error('[confirm] Resend responded', response.status, (await response.text()).slice(0, 300))
    return page(res, 502, 'Something went wrong', 'We could not confirm your signup. Please try the link again in a minute.')
  } catch (error) {
    console.error('[confirm] request failed', error)
    return page(res, 502, 'Something went wrong', 'We could not confirm your signup. Please try the link again in a minute.')
  }
}

// Optional "new subscriber" email to the owner. Never blocks or fails the signup.
async function notifyOwner(apiKey, signup) {
  const to = process.env.NOTIFY_EMAIL
  if (!to) return
  const name = signup.firstName ? ` (${signup.firstName})` : ''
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
        to: [to],
        subject: 'New TickerPod subscriber',
        text: `${signup.email}${name} just confirmed their signup for the TickerPod waitlist.`,
      }),
    })
    if (!response.ok) console.error('[confirm] owner notification failed', response.status)
  } catch (error) {
    console.error('[confirm] owner notification failed', error)
  }
}
