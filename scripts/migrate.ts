import nextEnv from '@next/env';
import { resolveDatabasePath } from '@/server/database/database-path';
import { applyMigrations, openDatabase } from '@/server/database/connection';

const development = !process.argv.includes('--production') && process.env.NODE_ENV !== 'production';
nextEnv.loadEnvConfig(process.cwd(), development);
const handle = openDatabase(resolveDatabasePath());
try {
  applyMigrations(handle);
} finally { handle.close(); }
