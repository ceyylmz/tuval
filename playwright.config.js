import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests', testMatch: '*.e2e.js', timeout: 40000, workers: 1, snapshotPathTemplate: 'tests/snapshots/{arg}{ext}',
  use: { baseURL: 'http://localhost:8080', viewport: { width: 1280, height: 800 }, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', launchOptions: process.env.CHROME ? { executablePath: process.env.CHROME } : {} },
  webServer: { command: 'node tests/static.js', url: 'http://localhost:8080', reuseExistingServer: true },
});
