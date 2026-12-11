import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const { episodes } = JSON.parse(readFileSync(new URL('../public_html/episodes/manifest.json', import.meta.url), 'utf8'))
const newest = episodes.reduce((latest, episode) => episode.recorded > latest.recorded ? episode : latest)
const match = episodes.find((episode) => episode.tickers.includes('VICI'))

test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return url.origin === new URL(baseURL).origin && !url.pathname.startsWith('/api/') &&
      route.request().resourceType() !== 'media'
      ? route.continue()
      : route.abort()
  })
  await page.goto('/')
})

function demoFor(page) {
  return page.locator('#try')
}

async function pick(demo, tickers) {
  for (const ticker of tickers) {
    await demo.getByRole('button', { name: ticker, exact: true }).click()
  }
}

async function expectEpisode(demo, episode) {
  await expect(demo.getByRole('heading', { name: episode.title, exact: true })).toBeVisible()
  await expect(demo.locator('audio')).toHaveAttribute('src', episode.file)
}

async function expectSteps(demo) {
  const steps = demo.getByRole('list', { name: 'How it works' }).getByRole('listitem')
  await expect(steps).toHaveText([
    'Pick 3 to 10 stocks you follow',
    'We line up a briefing for them',
    'Press play and listen',
  ])
  for (const step of await steps.all()) await expect(step).toBeVisible()
  return steps
}

test('shows the three steps and marks the current screen at 1280px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const demo = demoFor(page)
  const steps = await expectSteps(demo)
  const current = steps.and(demo.locator('[aria-current="step"]'))
  await expect(current).toHaveText(['Pick 3 to 10 stocks you follow'])
  await pick(demo, ['AMZN', 'VICI', 'MA'])
  await demo.getByRole('button', { name: 'Continue' }).click()
  await expect(current).toHaveText(['We line up a briefing for them'])
  await demo.getByRole('button', { name: 'Skip', exact: true }).click()
  await expectEpisode(demo, match)
  await expect(current).toHaveText(['Press play and listen'])
})

test('picks the greatest overlap and reports coverage and the recording date', async ({ page }) => {
  const demo = demoFor(page)
  await pick(demo, ['AMZN', 'VICI', 'MA', 'TSLA'])
  await demo.getByRole('button', { name: 'Continue' }).click()
  await demo.getByRole('button', { name: 'Skip', exact: true }).click()
  await expectEpisode(demo, match)
  await expect(demo.getByText('Covers: AMZN, VICI, MA', { exact: true })).toBeVisible()
  await expect(demo.getByText('Does not cover: TSLA', { exact: true })).toBeVisible()
  const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(match.recorded))
  await expect(demo.getByText(`This is a sample recorded on ${date}. The app builds a new briefing from the stocks you choose.`, { exact: true })).toBeVisible()
  await expect(demo.getByText(/not investment advice/)).toBeVisible()
})

test('falls back to the newest episode when no stocks overlap', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const demo = demoFor(page)
  await pick(demo, ['TSLA', 'NVDA', 'AMD'])
  await demo.getByRole('button', { name: 'Continue' }).click()
  await expectEpisode(demo, newest)
  await expect(demo.getByText('Covers: None', { exact: true })).toBeVisible()
})

test('only enables Continue for 3 through 10 picks', async ({ page }) => {
  const demo = demoFor(page)
  const next = demo.getByRole('button', { name: 'Continue' })
  await pick(demo, ['TSLA', 'NVDA'])
  await expect(next).toBeDisabled()
  await pick(demo, ['AMD'])
  await expect(next).toBeEnabled()
  await pick(demo, ['AAPL', 'AMZN', 'AVGO', 'COST', 'GOOGL', 'MA', 'META'])
  await expect(next).toBeEnabled()
  await pick(demo, ['MSFT'])
  await expect(demo.getByText('11 selected', { exact: true })).toBeVisible()
  await expect(next).toBeDisabled()
  await pick(demo, ['MSFT'])
  await expect(next).toBeEnabled()
})

test('the whole flow works with the keyboard', async ({ page }) => {
  // Drive media events without requiring a codec or waiting on audio playback.
  await page.evaluate(() => {
    const paused = new WeakMap()
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
      get() { return paused.get(this) ?? true },
    })
    HTMLMediaElement.prototype.play = function () {
      paused.set(this, false)
      this.dispatchEvent(new Event('play'))
      return Promise.resolve()
    }
    HTMLMediaElement.prototype.pause = function () {
      paused.set(this, true)
      this.dispatchEvent(new Event('pause'))
    }
  })
  const demo = demoFor(page)
  await expect(demo.getByRole('button', { name: 'AMZN', exact: true })).toBeVisible()
  await page.locator('.hero').getByRole('link', { name: 'Try it', exact: true }).press('Enter')
  const search = demo.getByRole('searchbox', { name: 'Search tickers' })
  for (const ticker of ['AMZN', 'VICI', 'MA']) {
    await expect(search).toBeFocused()
    await page.keyboard.type(ticker)
    await page.keyboard.press('Tab')
    await expect(demo.getByRole('button', { name: ticker, exact: true })).toBeFocused()
    await page.keyboard.press('Space')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
  }
  await page.keyboard.type('VICI')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(demo.getByRole('button', { name: 'Continue' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(demo.getByRole('button', { name: 'Skip', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expectEpisode(demo, match)
  await page.keyboard.press('Tab')
  const seek = demo.getByRole('slider', { name: 'Seek' })
  await expect(seek).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(seek).toHaveValue('1')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect(demo.getByRole('button', { name: 'Pause' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Space')
  await expect(demo.getByRole('button', { name: 'Play', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect(demo.getByRole('button', { name: 'Playback speed' })).toHaveText('1.25x')
  await page.keyboard.press('Tab')
  await expect(demo.getByRole('link', { name: 'Join the waitlist' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#signup$/)
})

test('research advances automatically after about three seconds and resolves ties by date', async ({ page }) => {
  const demo = demoFor(page)
  await pick(demo, ['AAPL', 'GOOGL', 'COST'])
  const start = new Date('2026-12-09T12:00:00Z')
  await page.clock.install({ time: start })
  await page.clock.pauseAt(new Date(start.getTime() + 60_000))
  await demo.getByRole('button', { name: 'Continue' }).evaluate((button) => button.click())
  const research = demo.getByRole('heading', { name: 'Researching your stocks…', exact: true })
  await expect(research).toBeVisible()
  await page.clock.runFor(2999)
  await expect(research).toBeVisible()
  await page.clock.runFor(1)
  await expectEpisode(demo, newest)
})

test('reduced motion advances without displaying research', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const demo = demoFor(page)
  await pick(demo, ['AMZN', 'VICI', 'MA'])
  const resultShownImmediately = await demo.getByRole('button', { name: 'Continue' }).evaluate((button) => {
    button.click()
    return !document.querySelector('[data-demo-result]').hidden
  })
  expect(resultShownImmediately).toBe(true)
  await expect(demo.getByRole('heading', { name: 'Researching your stocks…' })).toBeHidden()
  await expectEpisode(demo, match)
})

test('the phone fits at 375px through the flow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  const demo = demoFor(page)
  const noOverflow = () => expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBe(375)
  await expectSteps(demo)
  await noOverflow()
  await pick(demo, ['AMZN', 'VICI', 'MA'])
  await demo.getByRole('button', { name: 'Continue' }).click()
  await noOverflow()
  await demo.getByRole('button', { name: 'Skip', exact: true }).click()
  await expectEpisode(demo, match)
  await noOverflow()
})

test('the existing listen player independently switches samples', async ({ page }) => {
  const listen = page.locator('#listen')
  await expect(listen.locator('[data-list] button')).toHaveCount(episodes.length)
  const current = await listen.locator('[data-ep-title]').textContent()
  const other = episodes.find((episode) => episode.title !== current)
  await listen.getByRole('button', { name: new RegExp(other.title) }).click()
  await expect(listen.locator('[data-ep-title]')).toHaveText(other.title)
  await expect(listen.locator('[aria-current="true"]')).toContainText(other.title)
  const speed = listen.getByRole('button', { name: 'Playback speed' })
  await speed.click()
  await expect(speed).toHaveText('1.25x')
})
