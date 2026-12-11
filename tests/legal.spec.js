import { test, expect } from '@playwright/test'

const legalPages = [
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms of Service'],
  ['/support', 'Support'],
]

for (const [path, title] of legalPages) {
  test(`the homepage footer opens ${path}`, async ({ page }) => {
    await page.goto('/')
    const link = page.locator('footer').getByRole('link', { name: title, exact: true })
    await expect(link).toHaveAttribute('href', path)
    const [response] = await Promise.all([
      page.waitForResponse((response) => response.url() === new URL(path, page.url()).href
        && response.request().isNavigationRequest()),
      link.click(),
    ])
    expect(response.ok()).toBe(true)
    await expect(page).toHaveURL(path)
    await expect(page.getByRole('main').getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible()
  })
}

for (const source of ['/', ...legalPages.map(([path]) => path)]) {
  test(`all internal links and fragments work from ${source}`, async ({ page }) => {
    await page.goto(source)
    const origin = new URL(page.url()).origin
    const links = await page.locator('a').evaluateAll((anchors) => anchors.map((anchor) => ({
      href: anchor.getAttribute('href'),
      destination: anchor.href,
    })))

    const destinations = new Map()
    for (const { href, destination } of links) {
      expect(href?.trim(), `empty link on ${source}`).toBeTruthy()
      expect(href.trim(), `placeholder link on ${source}`).not.toBe('#')
      const url = new URL(destination)
      if (url.origin !== origin) continue

      const fragment = url.hash.slice(1)
      url.hash = ''
      if (!destinations.has(url.href)) destinations.set(url.href, new Set())
      if (fragment) destinations.get(url.href).add(decodeURIComponent(fragment))
    }

    for (const [url, fragments] of destinations) {
      const response = await page.goto(url)
      expect(response?.ok(), `${source} links to ${url} (HTTP ${response?.status()})`).toBe(true)
      for (const fragment of fragments) {
        const matches = await page.evaluate((id) =>
          Array.from(document.querySelectorAll('[id]')).filter((element) => element.id === id).length,
        fragment)
        expect(matches, `${source} links to ${url}#${fragment}`).toBe(1)
      }
    }
  })
}

test('support links to the support inbox and Apple refunds', async ({ page }) => {
  await page.goto('/support')
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'support@tickerpod.ai', exact: true }))
    .toHaveAttribute('href', 'mailto:support@tickerpod.ai')
  await expect(main.getByRole('link', { name: 'reportaproblem.apple.com', exact: true }))
    .toHaveAttribute('href', 'https://reportaproblem.apple.com')
})
