import { test, expect } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const SITE = join(process.cwd(), 'public_html')
const { episodes } = JSON.parse(readFileSync(join(SITE, 'episodes', 'manifest.json'), 'utf8'))

test('the home page describes a 7-day free trial', () => {
  const html = readFileSync(join(SITE, 'index.html'), 'utf8')
  expect(html).not.toMatch(/free beta|free during the beta/i)
  expect(html).toMatch(/7-day free trial/i)
})

test('every episode in the manifest has an audio file', () => {
  for (const { file } of episodes) {
    expect(existsSync(join(SITE, file)), `${file} should exist`).toBe(true)
  }
})

test('episodes are ordered newest first by recording date', () => {
  const dates = episodes.map(({ recorded }) => recorded)
  expect(dates).toEqual([...dates].sort().reverse())
})

for (const filename of [
  'oct_15_update_top_5 _stocks.mp3',
  'podcast-1765567072986-fhz79.wav',
  'Gemini_Generated_Image_l21l1pl21l1pl21l-removebg-preview.png',
]) {
  test(`unused media is absent: ${filename}`, () => {
    expect(existsSync(join(SITE, filename))).toBe(false)
  })
}
