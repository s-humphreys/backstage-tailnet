import { defineConfig } from '@playwright/test';

export default defineConfig({
  timeout: 120_000,
  expect: { timeout: 60_000 }, // The first page load compiles the app.
  use: {
    baseURL: 'http://localhost:3000',
    // Already on GitHub's runners, so there's nothing to download.
    channel: process.env.CHROMIUM_PATH ? undefined : 'chrome',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    viewport: { width: 1400, height: 1000 },
    screenshot: 'only-on-failure',
  },
  outputDir: '../test-results',
});
