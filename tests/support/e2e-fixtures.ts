import { test as base } from '@playwright/test';
import { startE2eApp } from './e2e-app';

export const test = base.extend<{
  aiMode:'fixture'|'unconfigured';
  app:Awaited<ReturnType<typeof startE2eApp>>;
}>({
  aiMode:['fixture',{option:true}],
  app:async ({aiMode},provide) => {
    const app = await startE2eApp({aiMode});
    try { await provide(app); } finally { await app.stop(); }
  },
});
export { expect } from '@playwright/test';
