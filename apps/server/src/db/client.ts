import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

export type Db = BetterSQLite3Database<typeof schema>;

export interface DatabaseHandle {
  db: Db;
  close: () => void;
}

const moduleDir = dirname(fileURLToPath(import.meta.url));

export function resolveMigrationsFolder(): string {
  const candidates = [
    resolve(moduleDir, '../drizzle'),
    resolve(moduleDir, '../../drizzle'),
    resolve(process.cwd(), 'drizzle'),
    resolve(process.cwd(), 'apps/server/drizzle'),
  ];
  const folder = candidates.find((candidate) => existsSync(resolve(candidate, 'meta/_journal.json')));
  if (!folder) {
    throw new Error(`Cannot find Drizzle migrations folder. Checked: ${candidates.join(', ')}`);
  }
  return folder;
}

export function createDatabase(dbPath: string): DatabaseHandle {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });

  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: resolveMigrationsFolder() });

  return { db, close: () => sqlite.close() };
}
