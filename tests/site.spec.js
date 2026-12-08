import { test, expect } from '@playwright/test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const SITE = join(process.cwd(), 'public_html')

test.describe('links', () => {
  test('no link on the home page is an empty placeholder', async ({ page }) => {
    await page.goto('/')
    const hrefs = await page.locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
    expect(hrefs.filter((href) => href === '#' || href === '' || href === null)).toEqual([])
  })

  test('the LinkedIn link goes to LinkedIn and opens safely in a new tab', async ({ page }) => {
    await page.goto('/')
    const link = page.locator('a:has(.sr-only:text("LinkedIn"))')
    await expect(link).toHaveAttribute('href', /^https:\/\/(www\.)?linkedin\.com\//)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', /noopener/)
  })

  test('every in-page anchor points at something that exists', async ({ page }) => {
    await page.goto('/')
    const anchors = await page.locator('a[href^="#"]').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
    for (const anchor of new Set(anchors.filter((a) => a.length > 1))) {
      await expect(page.locator(anchor), `${anchor} should exist`).toHaveCount(1)
    }
  })

  test('internal page links point at files that exist', async ({ page }) => {
    await page.goto('/')
    const hrefs = await page.locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
    const internal = hrefs.filter((h) => h.startsWith('/') && !h.startsWith('//')).map((h) => h.split('#')[0])
    for (const href of new Set(internal.filter(Boolean))) {
      const file = href === '/' ? 'index.html' : href.replace(/^\//, '')
      const candidates = [file, `${file}.html`]
      expect(candidates.some((c) => existsSync(join(SITE, c))), `${href} has a file`).toBe(true)
    }
  })

  test('the old Mailchimp scripts are gone', async ({ page }) => {
    const requests = []
    page.on('request', (request) => requests.push(request.url()))
    await page.goto('/')
    expect(requests.filter((url) => /mailchimp|list-manage/i.test(url))).toEqual([])
  })
})

test.describe('signup form', () => {
  test('a bad email shows a clear message and sends nothing', async ({ page }) => {
    let sent = 0
    await page.route('**/api/subscribe', (route) => {
      sent += 1
      route.fulfill({ status: 200, json: { message: "You're on the list!" } })
    })
    await page.goto('/')
    await page.fill('#signup-email', 'not-an-email')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText('Please enter a valid email address.')
    expect(sent).toBe(0)
  })

  test('addresses that do not end in .com are accepted', async ({ page }) => {
    let body
    await page.route('**/api/subscribe', (route) => {
      body = route.request().postDataJSON()
      route.fulfill({ status: 200, json: { message: "You're on the list!" } })
    })
    await page.goto('/')
    await page.fill('#signup-name', 'Sam')
    await page.fill('#signup-email', 'sam@example.org')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText("You're on the list!")
    expect(body).toMatchObject({ email: 'sam@example.org', firstName: 'Sam' })
  })

  test('a server error is shown and the form can be retried', async ({ page }) => {
    await page.route('**/api/subscribe', (route) =>
      route.fulfill({ status: 502, json: { message: 'We could not save your signup. Please try again.' } }),
    )
    await page.goto('/')
    await page.fill('#signup-email', 'sam@example.com')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText('We could not save your signup. Please try again.')
    await expect(page.locator('#signup-submit')).toBeEnabled()
  })

  test('a network failure is explained', async ({ page }) => {
    await page.route('**/api/subscribe', (route) => route.abort())
    await page.goto('/')
    await page.fill('#signup-email', 'sam@example.com')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText('Network problem. Please try again.')
  })

  test('after a successful signup the form can be used again', async ({ page }) => {
    await page.route('**/api/subscribe', (route) =>
      route.fulfill({ status: 200, json: { message: "You're on the list!" } }),
    )
    await page.goto('/')
    await page.fill('#signup-email', 'first@example.com')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText("You're on the list!")
    await expect(page.locator('#signup-submit')).toBeEnabled()
    await expect(page.locator('#signup-email')).toHaveValue('')
    await page.fill('#signup-email', 'bad')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText('Please enter a valid email address.')
  })

  test('input caps and the hidden bot trap are in place', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#signup-name')).toHaveAttribute('maxlength', '50')
    await expect(page.locator('#signup-email')).toHaveAttribute('maxlength', '254')
    const trap = page.locator('#signup-company')
    await expect(trap).toHaveAttribute('tabindex', '-1')
    await expect(trap).toBeHidden().catch(() => {}) // off-screen, not display:none
    const box = await trap.boundingBox()
    expect(box === null || box.x < -1000).toBe(true)
  })

  test('the form tells the server how long it was open', async ({ page }) => {
    let body
    await page.route('**/api/subscribe', (route) => {
      body = route.request().postDataJSON()
      route.fulfill({ status: 200, json: { message: "You're on the list!" } })
    })
    await page.goto('/')
    await page.fill('#signup-email', 'sam@example.com')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText("You're on the list!")
    expect(typeof body.elapsedMs).toBe('number')
  })

  test('an error message fades after 5 seconds and clears when typing', async ({ page }) => {
    await page.goto('/')
    await page.fill('#signup-email', 'abc')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText('Please enter a valid email address.')
    await expect(page.locator('#signup-message')).toHaveText('', { timeout: 7000 })
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText('Please enter a valid email address.')
    await page.fill('#signup-email', 'abcd')
    await expect(page.locator('#signup-message')).toHaveText('')
  })

  test('a success message stays on screen', async ({ page }) => {
    await page.route('**/api/subscribe', (route) =>
      route.fulfill({ status: 200, json: { message: 'Almost done! Check your email and click the link to confirm your signup.' } }),
    )
    await page.goto('/')
    await page.fill('#signup-email', 'sam@example.com')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toContainText('Almost done')
    await page.waitForTimeout(6500)
    await expect(page.locator('#signup-message')).toContainText('Almost done')
  })

  test('a plain-text 429 from the firewall gets a clear message', async ({ page }) => {
    await page.route('**/api/subscribe', (route) =>
      route.fulfill({ status: 429, contentType: 'text/plain', body: 'Too Many Requests' }),
    )
    await page.goto('/')
    await page.fill('#signup-email', 'sam@example.com')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText('Too many signups right now. Please try again in a minute.')
    await expect(page.locator('#signup-submit')).toBeEnabled()
  })

  test('a non-JSON server error page does not break the form', async ({ page }) => {
    await page.route('**/api/subscribe', (route) =>
      route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad gateway</h1>' }),
    )
    await page.goto('/')
    await page.fill('#signup-email', 'sam@example.com')
    await page.click('#signup-submit')
    await expect(page.locator('#signup-message')).toHaveText('Something went wrong. Please try again.')
    await expect(page.locator('#signup-submit')).toBeEnabled()
  })
})

test.describe('sample player', () => {
  test('shows a labeled sample with its real recording date and the disclaimer', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-ep-title]')).not.toHaveText('Loading…')
    await expect(page.locator('[data-ep-meta]')).toContainText(/Sample briefing · recorded [A-Z][a-z]+ \d{1,2}, 20\d\d/)
    await expect(page.locator('#listen')).toContainText('not investment advice')
    await expect(page.locator('[data-list] button')).toHaveCount(2)
  })

  test('the daily pick changes with the date and is stable within a day', async ({ page }) => {
    await page.goto('/')
    const picks = await page.evaluate(() => {
      const f = window.__pickForToday
      return [f(2, new Date(2026, 11, 2)), f(2, new Date(2026, 11, 2, 23, 59)), f(2, new Date(2026, 11, 3)), f(5, new Date(2026, 0, 1))]
    })
    expect(picks[0]).toBe(picks[1])
    expect(picks[2]).not.toBe(picks[0])
    for (const p of picks) expect(p).toBeGreaterThanOrEqual(0)
  })

  test('choosing another sample switches the title', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-ep-title]')).not.toHaveText('Loading…')
    const first = await page.locator('[data-ep-title]').textContent()
    const other = page.locator('[data-list] button:not([aria-current="true"])').first()
    await other.click()
    await expect(page.locator('[data-ep-title]')).not.toHaveText(first)
  })

  test('every listed episode file exists', async ({ page, request }) => {
    await page.goto('/')
    const manifest = await (await request.get('/episodes/manifest.json')).json()
    for (const episode of manifest.episodes) {
      const response = await request.get('/' + episode.file)
      expect(response.ok(), episode.file).toBe(true)
      expect(episode.recorded).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  test('a missing manifest shows a friendly message', async ({ page }) => {
    await page.route('**/episodes/manifest.json', (route) => route.fulfill({ status: 404, body: 'no' }))
    await page.goto('/')
    await expect(page.locator('[data-error]')).toContainText('could not be loaded')
  })
})

test.describe('no string-evaluating scripts', () => {
  for (const name of ['', 'privacy.html', 'terms.html', 'support.html']) {
    test(`/${name} loads no CDN scripts and has no inline eval`, async ({ page }) => {
      const scripts = []
      page.on('request', (request) => request.resourceType() === 'script' && scripts.push(request.url()))
      const errors = []
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
      await page.goto(`/${name}`)
      await page.waitForLoadState('networkidle')
      expect(scripts.filter((url) => !url.startsWith('http://127.0.0.1'))).toEqual([])
      expect(errors).toEqual([])
      const html = await page.content()
      expect(html).not.toMatch(/cdn\.tailwindcss\.com|text\/tailwindcss/)
    })
  }
})

test.describe('legal and support pages match the homepage', () => {
  for (const name of ['privacy.html', 'terms.html', 'support.html']) {
    test(`/${name} shares the homepage look and fits a phone screen`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 800 })
      await page.goto(`/${name}`)
      await expect(page.locator('link[href="styles.css"]')).toHaveCount(1)
      await expect(page.locator('header.site-header .brand')).toHaveText('TICKERPOD')
      await expect(page.locator('header.site-header a[href="/#signup"]')).toBeVisible()
      await expect(page.locator('footer.site-footer a.social')).toHaveAttribute('href', 'https://www.linkedin.com/company/tickerpod/')
      await expect(page.locator('footer.site-footer')).toContainText('© 2026 TICKERPOD')
      for (const href of ['/privacy', '/terms', '/support']) {
        await expect(page.locator(`footer.site-footer a[href="${href}"]`)).toBeVisible()
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  }

  for (const [name, width] of [['', 375], ['', 320], ['privacy.html', 320], ['terms.html', 320], ['support.html', 320]]) {
    test(`/${name} header button stays on one line at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(`/${name}`)
      const box = await page.locator('header.site-header .btn').boundingBox()
      expect(box.height).toBeLessThan(48)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  }
})

test('terms say the account can be deleted in the app, like privacy and support', async ({ page }) => {
  await page.goto('/terms.html')
  const main = page.locator('main')
  await expect(main).toContainText('You can delete your account at any time in the app under Settings → Delete Account.')
  await expect(main).toContainText('Deleting your account does not cancel an Apple subscription')
  await expect(main).not.toContainText('To delete your account and data, contact us')
  await expect(main).toContainText('Last Updated: December 2, 2026')
})

// Google Play requires a public page that names the app, gives the steps to
// delete an account, offers a way to ask without the app, and says what is
// deleted and kept.
test.describe('account deletion page', () => {
  test('explains in-app deletion, a no-app request, and what is deleted and kept', async ({ page }) => {
    const response = await page.goto('/delete-account.html')
    expect(response.status()).toBe(200)
    await expect(page.locator('h1')).toHaveText(/Delete Your Account/i)
    await expect(page.locator('main')).toContainText('TickerPod')
    await expect(page.locator('#in-the-app')).toContainText('Settings')
    await expect(page.locator('#by-email a[href^="mailto:support@tickerpod.ai"]')).toBeVisible()
    await expect(page.locator('#what-is-deleted')).toContainText('stock lists')
    await expect(page.locator('#what-is-kept')).toContainText("subscription isn't cancelled")
  })

  test('is linked from the support page and every footer', async ({ page }) => {
    await page.goto('/support.html')
    await expect(page.locator('main a[href="delete-account.html"]')).toBeVisible()
    for (const path of ['/', '/privacy.html', '/terms.html', '/support.html', '/delete-account.html']) {
      await page.goto(path)
      await expect(page.locator('footer a[href="/delete-account"]'), path).toBeVisible()
    }
  })
})
