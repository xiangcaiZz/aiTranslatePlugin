import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60000,
  workers: 1,
  webServer: {
    command: 'node tests/e2e/helpers/mock-server.mjs',
    port: 8787,
    reuseExistingServer: true
  }
});

