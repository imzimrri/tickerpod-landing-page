import { test } from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/confirm.js'
import { makeToken } from '../api/_token.js'

const SECRET = 'test-secret-long-enough-for-testing-1234567890'

async function call({ token, method = 'GET', env = {}, resend } = {}) {
  const saved = { ...process.env }
  Object.assign(process.env, { RESEND_API_KEY: 're_test', SIGNUP_SECRET: SECRET, ...env })
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return resend ? resend() : new Response('{}', { status: 200 })
  }
  const result = { headers: {} }
  const res = {
    setHeader: (k, v) => (result.headers[k] = v),
    status(code) { result.status = code; return this },
    send(html) { result.html = html; return this },
  }
  await handler({ method, query: { token } }, res)
  process.env = saved
  return { ...result, requests }
}

test('a valid link adds the contact without touching their opt-out state', async () => {
  const r = await call({ token: makeToken({ email: 'sam@example.org', firstName: 'Sam' }, SECRET), env: { RESEND_SEGMENT_ID: 'seg_1' } })
  assert.equal(r.status, 200)
  assert.match(r.html, /confirmed/i)
  assert.equal(r.requests[0].url, 'https://api.resend.com/contacts')
  const sent = JSON.parse(r.requests[0].options.body)
  assert.deepEqual(sent, { email: 'sam@example.org', first_name: 'Sam', segments: [{ id: 'seg_1' }] })
  assert.equal('unsubscribed' in sent, false)
})

test('clicking the link twice is fine', async () => {
  const r = await call({ token: makeToken({ email: 'a@b.co' }, SECRET), resend: () => new Response('exists', { status: 409 }) })
  assert.equal(r.status, 200)
})

test('forged, damaged, expired and missing tokens add nobody', async () => {
  const good = makeToken({ email: 'a@b.co' }, SECRET)
  const expired = makeToken({ email: 'a@b.co' }, SECRET, Date.now() - 2 * 24 * 60 * 60 * 1000)
  const forged = makeToken({ email: 'a@b.co' }, 'a-different-secret')
  const tampered = good.replace(/^./, (c) => (c === 'A' ? 'B' : 'A'))
  for (const token of [expired, forged, tampered, 'garbage', '', undefined, `${good}.extra`]) {
    const r = await call({ token })
    assert.equal(r.status, 400, String(token))
    assert.equal(r.requests.length, 0)
  }
})

test('only GET is allowed and a missing secret is handled', async () => {
  assert.equal((await call({ method: 'POST', token: 'x' })).status, 405)
  const r = await call({ token: 'x', env: { SIGNUP_SECRET: '' } })
  assert.equal(r.status, 500)
})

test('a rejected link says why, without echoing the token', async () => {
  const forged = makeToken({ email: 'a@b.co' }, 'a-different-secret')
  const r = await call({ token: forged })
  assert.equal(r.status, 400)
  assert.match(r.html, /code: bad-signature/)
  assert.ok(!r.html.includes(forged))
  assert.match((await call({ token: undefined })).html, /code: missing/)
  assert.match((await call({ token: 'garbage' })).html, /code: malformed/)
  const expired = makeToken({ email: 'a@b.co' }, SECRET, Date.now() - 2 * 24 * 60 * 60 * 1000)
  assert.match((await call({ token: expired })).html, /code: expired/)
})

test('the owner gets an email for a new subscriber when NOTIFY_EMAIL is set', async () => {
  const r = await call({ token: makeToken({ email: 'sam@example.org', firstName: 'Sam' }, SECRET), env: { NOTIFY_EMAIL: 'owner@example.com' } })
  assert.equal(r.status, 200)
  assert.equal(r.requests.length, 2)
  assert.equal(r.requests[1].url, 'https://api.resend.com/emails')
  const sent = JSON.parse(r.requests[1].options.body)
  assert.deepEqual(sent.to, ['owner@example.com'])
  assert.match(sent.text, /sam@example\.org \(Sam\)/)
})

test('no notification without NOTIFY_EMAIL, and none for a repeat click', async () => {
  const none = await call({ token: makeToken({ email: 'a@b.co' }, SECRET) })
  assert.equal(none.requests.length, 1)
  const repeat = await call({
    token: makeToken({ email: 'a@b.co' }, SECRET),
    env: { NOTIFY_EMAIL: 'owner@example.com' },
    resend: () => new Response('exists', { status: 409 }),
  })
  assert.equal(repeat.status, 200)
  assert.equal(repeat.requests.length, 1)
})

test('a failing notification never breaks the confirmation', async () => {
  let calls = 0
  const r = await call({
    token: makeToken({ email: 'a@b.co' }, SECRET),
    env: { NOTIFY_EMAIL: 'owner@example.com' },
    resend: () => (++calls === 1 ? new Response('{}', { status: 200 }) : new Response('boom', { status: 500 })),
  })
  assert.equal(r.status, 200)
  assert.match(r.html, /confirmed/i)
})
