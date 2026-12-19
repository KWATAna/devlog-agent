import { resolve } from 'node:path';
import { getCoreConfig } from '../config/env';

export function resolveDatabasePath(env = process.env, root = process.cwd()) {
  return resolve(root, getCoreConfig(env).databasePath);
}
