import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.js';
import {
  appendEvent,
  createProject,
  importSnapshot,
  listItems,
  listProjects,
  reorderProjects,
} from '../db/repository.js';
import { getInboxOrderMode } from '../db/settings.js';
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

  it('keeps the project sidebar order after a restore', () => {
    const source = createDatabase(':memory:');
    const target = createDatabase(':memory:');

    try {
      for (const name of ['Alpha', 'Beta', 'Gamma']) {
        createProject(source.db, { name, slug: name.toLowerCase() });
      }

      const reversed = listProjects(source.db)
        .map((project) => project.id)
        .reverse();
      reorderProjects(source.db, reversed);

      importSnapshot(target.db, buildSnapshot(source.db));

      expect(listProjects(target.db).map((project) => project.id)).toEqual(reversed);
    } finally {
      source.close();
      target.close();
    }
  });

  it('keeps a manual inbox order after a restore', () => {
    const source = createDatabase(':memory:');
    const target = createDatabase(':memory:');

    try {
      const ids = ['A', 'B', 'C'].map(() => randomUUID());
      for (const [index, itemId] of ids.entries()) {
        appendEvent(source.db, {
          type: 'item.add',
          projectId: null,
          payload: { itemId, kind: 'task', title: `Inbox ${index + 1}` },
        });
      }

      const original = listItems(source.db, { projectId: null }).map((item) => item.id);
      appendEvent(source.db, {
        type: 'item.reorder',
        projectId: null,
        payload: {
          itemId: original[0]!,
          beforeId: original[2]!,
          afterId: null,
        },
      });

      importSnapshot(target.db, buildSnapshot(source.db));

      expect(getInboxOrderMode(target.db)).toBe('manual');
      expect(listItems(target.db, { projectId: null }).map((item) => item.id)).toEqual(
        listItems(source.db, { projectId: null }).map((item) => item.id),
      );
    } finally {
      source.close();
      target.close();
    }
  });
});
