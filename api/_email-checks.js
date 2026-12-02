// Cheap checks that an address could really receive mail.
import { promises as dns } from 'node:dns'

const FAKE_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net', 'test.com', 'test.org', 'test.net', 'domain.com', 'email.com',
  'mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com',
  'trashmail.com', 'sharklasers.com', 'dispostable.com', 'getnada.com', 'throwawaymail.com',
])
const FAKE_TLDS = ['test', 'example', 'invalid', 'localhost', 'local']
const TYPOS = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmal.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'yaho.com': 'yahoo.com', 'outlok.com': 'outlook.com',
}

// Returns null when the address looks fine, otherwise the message to show.
export async function checkEmailDomain(email, { resolveMx = dns.resolveMx, resolve4 = dns.resolve4 } = {}) {
  const domain = email.split('@').pop()
  const tld = domain.split('.').pop()
  if (FAKE_DOMAINS.has(domain) || FAKE_TLDS.includes(tld)) return 'Please use a real email address.'
  if (TYPOS[domain]) return `Did you mean ${email.split('@')[0]}@${TYPOS[domain]}?`

  try {
    const records = await withTimeout(resolveMx(domain), 3000)
    if (records?.length) return null
  } catch (error) {
    if (!isNoRecords(error)) return null // DNS trouble on our side: let the signup through
  }
  try {
    const addresses = await withTimeout(resolve4(domain), 3000)
    if (addresses?.length) return null // no MX, but mail servers fall back to the domain itself
  } catch (error) {
    if (!isNoRecords(error)) return null
  }
  return "That email domain doesn't seem to accept email. Please check the spelling."
}

function isNoRecords(error) {
  return ['ENOTFOUND', 'ENODATA'].includes(error?.code)
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), ms))])
}
