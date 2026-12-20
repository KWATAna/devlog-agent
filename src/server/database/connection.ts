import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { planDate } from '../modules/ai/domain/plan-date';
import * as schema from './schema';

export function openDatabase(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), {recursive:true});
  const sqlite = new Database(path);
  try {
    sqlite.pragma('busy_timeout = 5000');
    sqlite.pragma('foreign_keys = ON');
    if (path !== ':memory:') sqlite.pragma('journal_mode = WAL');
    return {db: drizzle(sqlite, {schema}), sqlite, close: () => sqlite.close()};
  } catch (error) {
    sqlite.close();
    throw error;
  }
}

export type DatabaseHandle = ReturnType<typeof openDatabase>;

export function applyMigrations(handle: DatabaseHandle, folder = resolve('drizzle')) {
  // Migration 0002 assigns historical runs to the same calendar days as new plans.
  handle.sqlite.function('devlog_plan_date',(timestamp:number) => planDate(new Date(timestamp)));
  migrate(handle.db, {migrationsFolder: folder});
}
