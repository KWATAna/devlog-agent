import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir:'tests/e2e',
  workers:1,
  timeout:35_000,
  reporter:'list',
  use:{...devices['Desktop Chrome'],trace:'retain-on-failure',screenshot:'only-on-failure'},
});
