import Dexie, { type Table } from 'dexie';
import type { EventRecord, Item, Project, Setting } from '@octo/shared';

export type EventRow = EventRecord & {
  seq?: number;
};

export class OctoDatabase extends Dexie {
  projects!: Table<Project, string>;
  items!: Table<Item, string>;
  events!: Table<EventRow, number>;
  settings!: Table<Setting, string>;

  constructor(name = 'octo') {
    super(name);

    this.version(1).stores({
      projects: 'id, slug, status, deletedAt, createdAt',
      items: 'id, projectId, parentId, rank, createdAt, updatedAt, status, deletedAt',
      events: '++seq, id, projectId, itemId, createdAt',
      settings: 'key',
    });
  }
}

export function createOfflineDatabase(name = 'octo'): OctoDatabase {
  return new OctoDatabase(name);
}

export const offlineDb = createOfflineDatabase();
