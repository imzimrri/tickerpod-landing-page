import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkEmailDomain } from '../api/_email-checks.js'

const noRecords = Object.assign(new Error('no'), { code: 'ENOTFOUND' })
const mx = (records) => async () => records
const fail = (error) => async () => { throw error }

test('placeholder and disposable domains are refused', async () => {
  for (const email of ['test@test.com', 'a@example.com', 'a@mailinator.com', 'a@site.test', 'a@thing.invalid']) {
    assert.equal(await checkEmailDomain(email, { resolveMx: mx([{ exchange: 'x' }]) }), 'Please use a real email address.', email)
  }
})

test('common typos get a suggestion', async () => {
  assert.equal(await checkEmailDomain('sam@gmial.com'), 'Did you mean sam@gmail.com?')
})

test('a domain with mail servers passes', async () => {
  assert.equal(await checkEmailDomain('a@real.org', { resolveMx: mx([{ exchange: 'mail.real.org' }]) }), null)
})

test('no MX but an address record still passes (mail falls back to the domain)', async () => {
  assert.equal(await checkEmailDomain('a@real.org', { resolveMx: fail(noRecords), resolve4: async () => ['1.2.3.4'] }), null)
})

test('a domain that does not exist is refused', async () => {
  const r = await checkEmailDomain('a@nope-not-real.org', { resolveMx: fail(noRecords), resolve4: fail(noRecords) })
  assert.match(r, /doesn't seem to accept email/)
})

test('DNS trouble on our side lets the signup through', async () => {
  const timeout = Object.assign(new Error('t'), { code: 'ETIMEOUT' })
  assert.equal(await checkEmailDomain('a@real.org', { resolveMx: fail(timeout), resolve4: fail(timeout) }), null)
})
