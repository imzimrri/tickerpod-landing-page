import { test, expect } from '@playwright/test'
import { readFileSync, statSync } from 'node:fs'

const site = new URL('../public_html/', import.meta.url)
const homepage = 'https://www.tickerpod.ai/'

const read = (file) => readFileSync(new URL(file, site), 'utf8')
const isFile = (file) => statSync(new URL(file, site), { throwIfNoEntry: false })?.isFile()

test('the homepage has search and sharing metadata', () => {
  const head = read('index.html').match(/<head>([\s\S]*?)<\/head>/i)[1]
  const tags = Array.from(head.matchAll(/<(meta|link)\s+([^>]+)>/gi), ([, tag, attributes]) => ({
    tag,
    attributes: Object.fromEntries(Array.from(
      attributes.matchAll(/([\w-]+)\s*=\s*(['"])(.*?)\2/g),
      ([, name, , value]) => [name, value],
    )),
  }))
  const canonical = tags.find(({ tag, attributes }) =>
    tag === 'link' && attributes.rel === 'canonical')?.attributes.href
  const metadata = Object.fromEntries(tags.filter(({ tag }) => tag === 'meta')
    .map(({ attributes }) => [attributes.property ?? attributes.name, attributes.content]))

  for (const name of [
    'description', 'og:type', 'og:title', 'og:description', 'og:url', 'og:image', 'og:site_name',
    'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'theme-color',
  ]) {
    expect(metadata[name] ?? '', name).toMatch(/\S/)
  }
  expect(canonical).toBe(homepage)
  expect(metadata['og:url']).toBe(canonical)
  expect(metadata['og:type']).toBe('website')
  expect(metadata['twitter:card']).toBe('summary')

  const image = metadata['og:image']
  expect(image).toBe(new URL('tickerpod_logo.png', homepage).href)
  expect(isFile(new URL(image).pathname.slice(1))).toBe(true)
})

test('robots.txt allows crawling and points to the sitemap', () => {
  const directives = read('robots.txt').trim().split(/\r?\n/).filter(Boolean)
  expect(directives).toEqual([
    'User-agent: *',
    'Allow: /',
    `Sitemap: ${homepage}sitemap.xml`,
  ])
})

test('the sitemap lists exactly the existing public pages at clean URLs', () => {
  const locations = Array.from(read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g),
    ([, location]) => location.trim())

  expect(locations.toSorted()).toEqual(
    ['', 'privacy', 'support', 'terms'].map((path) => new URL(path, homepage).href),
  )
  for (const location of locations) {
    const path = new URL(location).pathname
    const file = path === '/' ? 'index.html' : `${path.slice(1)}.html`
    expect(isFile(file), location).toBe(true)
  }
})
