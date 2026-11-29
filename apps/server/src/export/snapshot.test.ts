import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.js';
import { appendEvent, createProject, importSnapshot, listItems } from '../db/repository.js';
import { buildSnapshot, snapshotToZip, zipToSnapshot } from './snapshot.js';

describe('export and import', () => {
  it('round-trips a snapshot through a zip into a fresh database', () => {
    const source = createDatabase(':memory:');
    const target = createDatabase(':memory:');

    try {
      const project = createProject(source.db, { name: 'Export Me', slug: 'export-me' });
      const itemId = randomUUID();
      appendEvent(source.db, {
        type: 'item.add',
        projectId: project.id,
        payload: { itemId, kind: 'task', title: 'Keep this task', tags: ['important'] },
      });
      appendEvent(source.db, {
        type: 'item.status',
        projectId: project.id,
        payload: { itemId, status: 'done', title: 'Keep this task', previousStatus: 'open' },
      });

      const snapshot = buildSnapshot(source.db);
      const zip = snapshotToZip(snapshot);
      const parsed = zipToSnapshot(zip);

      expect(parsed.projects).toHaveLength(1);
      expect(parsed.events).toHaveLength(2);
      expect(parsed.items[0]?.title).toBe('Keep this task');

      importSnapshot(target.db, parsed);

      expect(listItems(target.db, { projectId: project.id })).toEqual(
        listItems(source.db, { projectId: project.id }),
      );
    } finally {
      source.close();
      target.close();
    }
  });
});
