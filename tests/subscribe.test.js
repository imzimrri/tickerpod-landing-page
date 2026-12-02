// Unit tests for api/subscribe.js with Resend mocked. Run: node --test tests/subscribe.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/subscribe.js'

function call({ method = 'POST', body = {}, env = {}, resend, origin = 'https://tickerpod.ai' } = {}) {
  const saved = { ...process.env }
  Object.assign(process.env, { RESEND_API_KEY: 're_test', ...env })
  for (const key of Object.keys(env)) if (env[key] === undefined) delete process.env[key]
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return resend ? resend() : new Response('{}', { status: 200 })
  }
  const result = { headers: {} }
  const res = {
    setHeader: (k, v) => (result.headers[k] = v),
    status(code) {
      result.status = code
      return this
    },
    json(data) {
      result.body = data
      return this
    },
  }
  return handler({ method, body: method === 'POST' && body !== null && 'elapsedMs' in body ? body : { elapsedMs: 5000, ...body }, headers: origin ? { origin } : {} }, res).then(() => {
    process.env = saved
    return { ...result, requests }
  })
}

test('rejects anything but POST', async () => {
  const r = await call({ method: 'GET' })
  assert.equal(r.status, 405)
})

test('rejects an invalid email without calling Resend', async () => {
  const r = await call({ body: { email: 'nope' } })
  assert.equal(r.status, 400)
  assert.equal(r.requests.length, 0)
})

test('accepts non-.com addresses and sends the contact to Resend', async () => {
  const r = await call({ body: { email: 'Sam@Example.ORG', firstName: 'Sam' }, env: { RESEND_SEGMENT_ID: 'seg_1' } })
  assert.equal(r.status, 200)
  const sent = JSON.parse(r.requests[0].options.body)
  assert.deepEqual(sent, { email: 'sam@example.org', first_name: 'Sam', segments: [{ id: 'seg_1' }] })
  assert.equal('unsubscribed' in sent, false, 'must never change an existing contact opt-out state')
  assert.equal(r.requests[0].url, 'https://api.resend.com/contacts')
  assert.equal(r.requests[0].options.headers.Authorization, 'Bearer re_test')
  assert.ok(r.requests[0].options.headers['User-Agent'])
})

test('a filled honeypot looks successful but sends nothing', async () => {
  const r = await call({ body: { email: 'a@b.co', company: 'Acme' } })
  assert.equal(r.status, 200)
  assert.equal(r.requests.length, 0)
})

test('missing API key gives a safe error', async () => {
  const r = await call({ body: { email: 'a@b.co' }, env: { RESEND_API_KEY: undefined } })
  assert.equal(r.status, 500)
  assert.doesNotMatch(r.body.message, /RESEND/)
})

test('Resend failures become a friendly message and rate limits are explained', async () => {
  let r = await call({ body: { email: 'a@b.co' }, resend: () => new Response('boom', { status: 500 }) })
  assert.equal(r.status, 502)
  r = await call({ body: { email: 'a@b.co' }, resend: () => new Response('slow', { status: 429 }) })
  assert.equal(r.status, 429)
})

test('a duplicate response does not reveal that the address already exists', async () => {
  const r = await call({ body: { email: 'a@b.co' }, resend: () => new Response('exists', { status: 409 }) })
  assert.equal(r.status, 200)
  assert.equal(r.body.message, "You're on the list!")
})

test('rejects posts that do not come from our own site', async () => {
  for (const origin of [null, 'https://evil.example', 'http://tickerpod.ai', 'https://tickerpod.ai.evil.example']) {
    const r = await call({ body: { email: 'a@b.co' }, origin })
    assert.equal(r.status, 403, `origin ${origin}`)
    assert.equal(r.requests.length, 0)
  }
})

test('accepts the www site and Vercel preview deployments', async () => {
  for (const origin of ['https://www.tickerpod.ai', 'https://tickerpod-landing-page-git-fix-site-bugs-x.vercel.app']) {
    const r = await call({ body: { email: 'a@b.co' }, origin })
    assert.equal(r.status, 200, `origin ${origin}`)
  }
})

test('a form submitted too fast looks successful but sends nothing', async () => {
  const r = await call({ body: { email: 'a@b.co', elapsedMs: 300 } })
  assert.equal(r.status, 200)
  assert.equal(r.requests.length, 0)
  const missing = await call({ body: { email: 'a@b.co', elapsedMs: 'soon' } })
  assert.equal(missing.requests.length, 0)
})

test('names: letters only and at most 50 characters', async () => {
  for (const name of ['Sam <script>', 'http://spam.example', 'x'.repeat(51), '12345']) {
    const r = await call({ body: { email: 'a@b.co', firstName: name } })
    assert.equal(r.status, 400, name)
    assert.equal(r.requests.length, 0)
  }
  for (const name of ["Zoë", "O'Brien", 'Mary-Jane', 'José Luis', '李']) {
    const r = await call({ body: { email: 'a@b.co', firstName: name } })
    assert.equal(r.status, 200, name)
  }
})

test('emails longer than 254 characters are refused', async () => {
  const r = await call({ body: { email: `${'a'.repeat(250)}@b.co` } })
  assert.equal(r.status, 400)
  assert.equal(r.requests.length, 0)
})
