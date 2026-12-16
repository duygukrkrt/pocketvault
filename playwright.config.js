const { defineConfig } = require('@playwright/test');

// Yerelde sistemdeki Chrome'u kullanmak için: CHROME_PATH=/usr/bin/google-chrome npm run e2e
module.exports = defineConfig({
  testDir: 'e2e',
  timeout: 30000,
  workers: 2,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    viewport: { width: 420, height: 900 },
    acceptDownloads: true,
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  webServer: {
    command: 'node e2e/serve.js',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
