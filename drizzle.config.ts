import * as nextEnv from '@next/env';
import { defineConfig } from 'drizzle-kit';
import { resolveDatabasePath } from './src/server/database/database-path';

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/server/database/schema/index.ts',
  out: './drizzle',
  dbCredentials: {url:resolveDatabasePath()},
});
