// Unit tests for api/subscribe.js with Resend and DNS mocked. Run: node --test tests/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from '../api/subscribe.js'
import { readToken } from '../api/_token.js'

const SECRET = 'test-secret-long-enough-for-testing-1234567890'

async function call({ method = 'POST', body = {}, env = {}, resend, origin = 'https://tickerpod.ai', domainProblem = null } = {}) {
  const saved = { ...process.env }
  Object.assign(process.env, { RESEND_API_KEY: 're_test', SIGNUP_SECRET: SECRET, ...env })
  for (const key of Object.keys(env)) if (env[key] === undefined) delete process.env[key]
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return resend ? resend() : new Response('{}', { status: 200 })
  }
  const result = { headers: {} }
  const res = {
    setHeader: (k, v) => (result.headers[k] = v),
    status(code) { result.status = code; return this },
    json(data) { result.body = data; return this },
  }
  const handler = createHandler({ checkDomain: async () => domainProblem })
  const withTiming = method === 'POST' && body !== null && 'elapsedMs' in body ? body : { elapsedMs: 5000, ...body }
  await handler({ method, body: withTiming, headers: origin ? { origin } : {} }, res)
  process.env = saved
  return { ...result, requests }
}

test('rejects anything but POST', async () => {
  assert.equal((await call({ method: 'GET' })).status, 405)
})

test('rejects an invalid email without sending anything', async () => {
  const r = await call({ body: { email: 'nope' } })
  assert.equal(r.status, 400)
  assert.equal(r.requests.length, 0)
})

test('a valid signup sends a confirmation email, not a contact', async () => {
  const r = await call({ body: { email: 'Sam@Example.ORG', firstName: 'Sam' } })
  assert.equal(r.status, 200)
  assert.match(r.body.message, /confirm/i)
  assert.equal(r.requests.length, 1)
  assert.equal(r.requests[0].url, 'https://api.resend.com/emails')
  const sent = JSON.parse(r.requests[0].options.body)
  assert.deepEqual(sent.to, ['sam@example.org'])
  assert.match(sent.subject, /confirm/i)
  assert.equal(r.requests[0].options.headers.Authorization, 'Bearer re_test')
  const link = sent.text.match(/https:\/\/tickerpod\.ai\/api\/confirm\?token=\S+/)[0]
  const token = decodeURIComponent(link.split('token=')[1])
  assert.deepEqual(readToken(token, SECRET), { email: 'sam@example.org', firstName: 'Sam' })
})

test('the confirmation link points at the site the form was submitted from', async () => {
  const origin = 'https://tickerpod-landing-page-git-fix-site-bugs-x.vercel.app'
  const r = await call({ body: { email: 'a@b.co' }, origin })
  assert.equal(r.status, 200)
  assert.match(JSON.parse(r.requests[0].options.body).text, new RegExp(`${origin}/api/confirm\\?token=`))
})

test('a name with markup cannot reach the email', async () => {
  const r = await call({ body: { email: 'a@b.co', firstName: '<b>x</b>' } })
  assert.equal(r.status, 400)
  assert.equal(r.requests.length, 0)
})

test('a domain that cannot receive mail is refused with the reason', async () => {
  const r = await call({ body: { email: 'a@nowhere.invalid' }, domainProblem: 'Please use a real email address.' })
  assert.equal(r.status, 400)
  assert.equal(r.body.message, 'Please use a real email address.')
  assert.equal(r.requests.length, 0)
})

test('a filled honeypot looks successful but sends nothing', async () => {
  const r = await call({ body: { email: 'a@b.co', company: 'Acme' } })
  assert.equal(r.status, 200)
  assert.equal(r.requests.length, 0)
})

test('a form submitted too fast looks successful but sends nothing', async () => {
  assert.equal((await call({ body: { email: 'a@b.co', elapsedMs: 300 } })).requests.length, 0)
  assert.equal((await call({ body: { email: 'a@b.co', elapsedMs: 'soon' } })).requests.length, 0)
})

test('rejects posts that do not come from our own site', async () => {
  for (const origin of [null, 'https://evil.example', 'http://tickerpod.ai', 'https://tickerpod.ai.evil.example']) {
    const r = await call({ body: { email: 'a@b.co' }, origin })
    assert.equal(r.status, 403, `origin ${origin}`)
    assert.equal(r.requests.length, 0)
  }
})

test('names: letters only, at most 50 characters', async () => {
  for (const name of ['Sam <script>', 'http://spam.example', 'x'.repeat(51), '12345']) {
    assert.equal((await call({ body: { email: 'a@b.co', firstName: name } })).status, 400, name)
  }
  for (const name of ['Zoë', "O'Brien", 'Mary-Jane', 'José Luis', '李']) {
    assert.equal((await call({ body: { email: 'a@b.co', firstName: name } })).status, 200, name)
  }
})

test('emails longer than 254 characters are refused', async () => {
  assert.equal((await call({ body: { email: `${'a'.repeat(250)}@b.co` } })).status, 400)
})

test('missing secrets give a safe error', async () => {
  for (const env of [{ RESEND_API_KEY: undefined }, { SIGNUP_SECRET: undefined }]) {
    const r = await call({ body: { email: 'a@b.co' }, env })
    assert.equal(r.status, 500)
    assert.doesNotMatch(r.body.message, /RESEND|SECRET/)
  }
})

test('Resend failures become friendly messages', async () => {
  assert.equal((await call({ body: { email: 'a@b.co' }, resend: () => new Response('boom', { status: 500 }) })).status, 502)
  assert.equal((await call({ body: { email: 'a@b.co' }, resend: () => new Response('slow', { status: 429 }) })).status, 429)
})
