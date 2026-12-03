import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    // Plain static server; the signup function is mocked inside the tests.
    command: 'python3 -m http.server 4173 --directory public_html',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
  },
})
