import nextEnv from '@next/env';
import { resolveDatabasePath } from '@/server/database/database-path';
import { applyMigrations, openDatabase } from '@/server/database/connection';

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');
const handle = openDatabase(resolveDatabasePath());
try {
  applyMigrations(handle);
} finally { handle.close(); }
