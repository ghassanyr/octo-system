import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OctoDatabase } from './db';
import {
  appendEvent,
  createProject,
  deleteProject,
  getDoneEntries,
  getItem,
  getProjectBySlug,
  getStaleItems,
  importSnapshot,
  listItems,
  listProjects,
  purgeExpiredChildren,
  rebuildProjection,
  redoLast,
  reorderProjects,
  searchItems,
  setOrderMode,
  undoLast,
  updateProject,
} from './repository';
import { getInboxOrderMode } from './settings';
import { buildSnapshot, snapshotFromJson, snapshotToJson } from './snapshot';

let db: OctoDatabase;
let dbName: string;
let counter = 0;

beforeEach(() => {
  dbName = `octo-test-${Date.now()}-${counter++}`;
  db = new OctoDatabase(dbName);
});

afterEach(async () => {
  db.close();
  await Dexie.delete(dbName);
});

describe('offline event log and projection', () => {
  it('folds events into item state and rebuilds identically', async () => {
    const project = await createProject(db, { name: 'Alpha', slug: 'alpha' });
    const itemId = crypto.randomUUID();

    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId, kind: 'task', title: 'Write docs', tags: ['docs'] },
    });
    await appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId, status: 'doing', title: 'Write docs', previousStatus: 'open' },
    });
    await appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId, status: 'done', title: 'Write docs', previousStatus: 'doing' },
    });

    const item = await getItem(db, itemId);
    expect(item).toMatchObject({ title: 'Write docs', status: 'done', tags: ['docs'] });
    expect(item?.completedAt).toBeTruthy();

    const before = await listItems(db, { projectId: project.id });
    await rebuildProjection(db);
    expect(await listItems(db, { projectId: project.id })).toEqual(before);
  });

  it('keeps manual order stable across a rebuild without changing timestamps', async () => {
    const project = await createProject(db, { name: 'Beta', slug: 'beta' });
    await setOrderMode(db, project.id, 'manual');

    const ids: string[] = [];
    for (const title of ['A', 'B', 'C']) {
      const itemId = crypto.randomUUID();
      ids.push(itemId);
      await appendEvent(db, {
        type: 'item.add',
        projectId: project.id,
        payload: { itemId, kind: 'task', title },
      });
    }

    const [a, b, c] = ids as [string, string, string];
    await appendEvent(db, {
      type: 'item.reorder',
      projectId: project.id,
      payload: { itemId: c, beforeId: a, afterId: b },
    });

    const ordered = async () =>
      (await listItems(db, { projectId: project.id, orderMode: 'manual' })).map(
        (item) => item.title,
      );

    expect(await ordered()).toEqual(['A', 'C', 'B']);
    const timestamps = (await listItems(db, { projectId: project.id })).map(
      (item) => item.createdAt,
    );

    await rebuildProjection(db);
    expect(await ordered()).toEqual(['A', 'C', 'B']);
    expect(
      (await listItems(db, { projectId: project.id })).map((item) => item.createdAt),
    ).toEqual(timestamps);
  });

  it('undoes successive actions rather than repeating the same undo', async () => {
    const project = await createProject(db, { name: 'Gamma', slug: 'gamma' });
    const ids: string[] = [];
    for (const title of ['first', 'second']) {
      const itemId = crypto.randomUUID();
      ids.push(itemId);
      await appendEvent(db, {
        type: 'item.add',
        projectId: project.id,
        payload: { itemId, kind: 'task', title },
      });
    }

    expect(await undoLast(db, project.id)).not.toBeNull();
    expect((await getItem(db, ids[1]!))?.deletedAt).toBeTruthy();
    expect((await getItem(db, ids[0]!))?.deletedAt).toBeNull();

    expect(await undoLast(db, project.id)).not.toBeNull();
    expect((await getItem(db, ids[0]!))?.deletedAt).toBeTruthy();
  });

  it('redoes the most recent undone action', async () => {
    const project = await createProject(db, { name: 'Delta', slug: 'delta' });
    const itemId = crypto.randomUUID();

    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId, kind: 'task', title: 'Ship it' },
    });
    await appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId, status: 'done', title: 'Ship it' },
    });
    expect((await getItem(db, itemId))?.status).toBe('done');

    expect(await undoLast(db, project.id)).not.toBeNull();
    expect((await getItem(db, itemId))?.status).toBe('open');

    expect(await redoLast(db, project.id)).not.toBeNull();
    expect((await getItem(db, itemId))?.status).toBe('done');

    expect(await undoLast(db, project.id)).not.toBeNull();
    expect((await getItem(db, itemId))?.status).toBe('open');
    expect(await redoLast(db, project.id)).not.toBeNull();
    expect((await getItem(db, itemId))?.status).toBe('done');

    await appendEvent(db, {
      type: 'item.edit',
      projectId: project.id,
      payload: { itemId, title: 'Ship it now' },
    });
    expect(await redoLast(db, project.id)).toBeNull();
  });

  it('restores status and order from generated undo metadata', async () => {
    const project = await createProject(db, { name: 'Epsilon', slug: 'epsilon' });
    await setOrderMode(db, project.id, 'manual');

    const ids: string[] = [];
    for (const title of ['A', 'B', 'C']) {
      const itemId = crypto.randomUUID();
      ids.push(itemId);
      await appendEvent(db, {
        type: 'item.add',
        projectId: project.id,
        payload: { itemId, kind: 'task', title },
      });
    }
    const [a, b, c] = ids as [string, string, string];

    const ordered = async () =>
      (await listItems(db, { projectId: project.id, orderMode: 'manual' })).map(
        (item) => item.title,
      );

    await appendEvent(db, {
      type: 'item.reorder',
      projectId: project.id,
      payload: { itemId: c, beforeId: a, afterId: b },
    });
    expect(await ordered()).toEqual(['A', 'C', 'B']);

    expect(await undoLast(db, project.id)).not.toBeNull();
    expect(await ordered()).toEqual(['A', 'B', 'C']);

    await appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId: a, status: 'doing', title: 'A' },
    });
    expect((await getItem(db, a))?.status).toBe('doing');

    expect(await undoLast(db, project.id)).not.toBeNull();
    expect((await getItem(db, a))?.status).toBe('open');
  });

  it('finds completed work in a date range and surfaces stale items', async () => {
    const project = await createProject(db, { name: 'Delta', slug: 'delta' });
    const itemId = crypto.randomUUID();
    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId, kind: 'task', title: 'Ship it' },
    });
    await appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId, status: 'done', title: 'Ship it', previousStatus: 'open' },
    });

    const now = new Date().toISOString();
    expect(await getDoneEntries(db, '2000-01-01T00:00:00.000Z', now)).toMatchObject([
      { title: 'Ship it' },
    ]);

    expect(await undoLast(db, project.id)).not.toBeNull();
    expect(await getDoneEntries(db, '2000-01-01T00:00:00.000Z', now)).toEqual([]);

    const staleId = crypto.randomUUID();
    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: staleId, kind: 'task', title: 'Old task' },
    });
    await db.items.update(staleId, { updatedAt: '2000-01-01T00:00:00.000Z' });

    expect((await getStaleItems(db, 14, now)).map((item) => item.title)).toEqual([
      'Old task',
    ]);
    expect((await searchItems(db, 'Ship')).map((item) => item.title)).toEqual(['Ship it']);
  });

  it('inherits the parent project, hides with a deleted parent, and restores on undo', async () => {
    const project = await createProject(db, { name: 'Atlas', slug: 'atlas-nested' });
    const other = await createProject(db, { name: 'Beacon', slug: 'beacon-nested' });
    const parentId = crypto.randomUUID();
    const childId = crypto.randomUUID();

    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: parentId, kind: 'task', title: 'Parent' },
    });
    const child = await appendEvent(db, {
      type: 'item.add',
      projectId: other.id,
      payload: { itemId: childId, kind: 'task', title: 'Child', parentId },
    });

    expect(child.projectId).toBe(project.id);
    expect(await getItem(db, childId)).toMatchObject({
      parentId,
      projectId: project.id,
    });

    await appendEvent(db, {
      type: 'item.delete',
      projectId: project.id,
      payload: { itemId: parentId },
    });
    expect(await listItems(db, { projectId: project.id })).toEqual([]);
    expect((await getItem(db, childId))?.deletedAt).toBeNull();

    await undoLast(db, project.id);
    expect(
      (await listItems(db, { projectId: project.id })).map((item) => item.title).sort(),
    ).toEqual(['Child', 'Parent']);
  });

  it('moves children with their parent', async () => {
    const project = await createProject(db, { name: 'Alpha', slug: 'alpha-move' });
    const destination = await createProject(db, { name: 'Beta', slug: 'beta-move' });
    const parentId = crypto.randomUUID();
    const childId = crypto.randomUUID();

    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: parentId, kind: 'task', title: 'Parent' },
    });
    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: childId, kind: 'task', title: 'Child', parentId },
    });

    await appendEvent(db, {
      type: 'item.move',
      projectId: project.id,
      payload: { itemId: parentId, projectId: destination.id },
    });

    expect((await getItem(db, parentId))?.projectId).toBe(destination.id);
    expect((await getItem(db, childId))?.projectId).toBe(destination.id);
    expect(await listItems(db, { projectId: project.id })).toEqual([]);
    expect(
      (await listItems(db, { projectId: destination.id }))
        .map((item) => item.title)
        .sort(),
    ).toEqual(['Child', 'Parent']);
  });

  it('keeps sub-items out of search, digest, and stale unless their parent matches', async () => {
    const project = await createProject(db, { name: 'Launch', slug: 'launch-nested' });
    const parentId = crypto.randomUUID();
    const childId = crypto.randomUUID();
    const now = new Date().toISOString();

    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: parentId, kind: 'task', title: 'Launch checklist' },
    });
    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: childId, kind: 'task', title: 'Pick venue', parentId },
    });

    await db.items.update(parentId, { updatedAt: '2000-01-01T00:00:00.000Z' });
    await db.items.update(childId, { updatedAt: '2000-01-01T00:00:00.000Z' });

    expect((await getStaleItems(db, 14, now)).map((item) => item.title)).toEqual([
      'Launch checklist',
    ]);
    expect(await searchItems(db, 'Pick')).toEqual([]);
    expect(
      (await searchItems(db, 'Launch')).map((item) => item.title).sort(),
    ).toEqual(['Launch checklist', 'Pick venue']);

    await appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: {
        itemId: childId,
        status: 'done',
        title: 'Pick venue',
        previousStatus: 'open',
      },
    });
    expect(
      await getDoneEntries(db, '2000-01-01T00:00:00.000Z', now),
    ).toEqual([]);
  });

  it('purges children two weeks after the parent was deleted', async () => {
    const project = await createProject(db, { name: 'Purge', slug: 'purge-nested' });
    const parentId = crypto.randomUUID();
    const childId = crypto.randomUUID();

    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: parentId, kind: 'task', title: 'Parent' },
    });
    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: childId, kind: 'task', title: 'Child', parentId },
    });
    await appendEvent(
      db,
      {
        type: 'item.delete',
        projectId: project.id,
        payload: { itemId: parentId },
      },
      { createdAt: new Date(Date.now() - 15 * 86_400_000).toISOString() },
    );

    expect(await purgeExpiredChildren(db)).toBe(1);
    expect(await getItem(db, childId)).toBeNull();
    expect(await getItem(db, parentId)).not.toBeNull();

    await rebuildProjection(db);
    expect(await getItem(db, childId)).toBeNull();
    expect(await getItem(db, parentId)).not.toBeNull();

    expect(await undoLast(db, project.id)).not.toBeNull();
    expect((await getItem(db, parentId))?.deletedAt).toBeNull();
    expect(await getItem(db, childId)).toBeNull();
  });
});

describe('offline projects and snapshots', () => {
  it('keeps project sidebar order after reorder and restore', async () => {
    for (const name of ['Alpha', 'Beta', 'Gamma']) {
      await createProject(db, { name, slug: name.toLowerCase() });
    }

    const reversed = (await listProjects(db)).map((project) => project.id).reverse();
    expect((await reorderProjects(db, reversed)).map((project) => project.id)).toEqual(
      reversed,
    );

    const restored = new OctoDatabase(`${dbName}-restored`);
    try {
      await importSnapshot(restored, await buildSnapshot(db));
      expect((await listProjects(restored)).map((project) => project.id)).toEqual(
        reversed,
      );
    } finally {
      restored.close();
      await Dexie.delete(`${dbName}-restored`);
    }
  });

  it('keeps a manual inbox order after a snapshot round-trip', async () => {
    const ids = ['A', 'B', 'C'].map(() => crypto.randomUUID());
    for (const [index, itemId] of ids.entries()) {
      await appendEvent(db, {
        type: 'item.add',
        projectId: null,
        payload: { itemId, kind: 'task', title: `Inbox ${index + 1}` },
      });
    }

    const original = (await listItems(db, { projectId: null })).map((item) => item.id);
    await appendEvent(db, {
      type: 'item.reorder',
      projectId: null,
      payload: {
        itemId: original[0]!,
        beforeId: original[2]!,
        afterId: null,
      },
    });

    const restored = new OctoDatabase(`${dbName}-restored`);
    try {
      await importSnapshot(restored, await buildSnapshot(db));

      expect(await getInboxOrderMode(restored)).toBe('manual');
      expect(
        (await listItems(restored, { projectId: null })).map((item) => item.id),
      ).toEqual(
        (await listItems(db, { projectId: null })).map((item) => item.id),
      );
    } finally {
      restored.close();
      await Dexie.delete(`${dbName}-restored`);
    }
  });

  it('round-trips a snapshot through JSON', async () => {
    const project = await createProject(db, { name: 'Export Me', slug: 'export-me' });
    const itemId = crypto.randomUUID();
    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId, kind: 'task', title: 'Keep this task', tags: ['important'] },
    });
    await appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: {
        itemId,
        status: 'done',
        title: 'Keep this task',
        previousStatus: 'open',
      },
    });

    const snapshot = await buildSnapshot(db);
    const parsed = snapshotFromJson(snapshotToJson(snapshot));

    expect(parsed.projects).toHaveLength(1);
    expect(parsed.events).toHaveLength(2);
    expect(parsed.items[0]?.title).toBe('Keep this task');

    const restored = new OctoDatabase(`${dbName}-restored`);
    try {
      await importSnapshot(restored, parsed);
      expect(await listItems(restored, { projectId: project.id })).toEqual(
        await listItems(db, { projectId: project.id }),
      );
    } finally {
      restored.close();
      await Dexie.delete(`${dbName}-restored`);
    }
  });

  it('updates, looks up, archives, and soft deletes projects', async () => {
    const project = await createProject(db, {
      name: 'Alpha',
      slug: 'alpha-project',
      description: null,
    });

    expect(await getProjectBySlug(db, 'alpha-project')).toMatchObject({ id: project.id });
    expect(
      await updateProject(db, project.id, { name: 'Alpha Renamed' }),
    ).toMatchObject({ name: 'Alpha Renamed' });

    const deleted = await deleteProject(db, project.id);
    expect(deleted).toMatchObject({ status: 'archived', deletedAt: expect.any(String) });
    expect(await listProjects(db)).toEqual([]);
    expect(await getProjectBySlug(db, 'alpha-project')).toBeNull();
  });
});

describe('offline inverse events', () => {
  it('restores edits, moves, and snoozes', async () => {
    const project = await createProject(db, { name: 'Move', slug: 'move-source' });
    const destination = await createProject(db, { name: 'Target', slug: 'move-target' });
    const itemId = crypto.randomUUID();

    await appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId, kind: 'task', title: 'Original title' },
    });
    const original = await getItem(db, itemId);

    await appendEvent(db, {
      type: 'item.edit',
      projectId: project.id,
      payload: { itemId, title: 'Edited title' },
    });
    expect((await getItem(db, itemId))?.title).toBe('Edited title');
    await undoLast(db, project.id);
    expect((await getItem(db, itemId))?.title).toBe('Original title');

    await appendEvent(db, {
      type: 'item.move',
      projectId: project.id,
      payload: { itemId, projectId: destination.id },
    });
    expect((await getItem(db, itemId))?.projectId).toBe(destination.id);
    await undoLast(db, project.id);
    expect((await getItem(db, itemId))?.projectId).toBe(project.id);
    expect((await getItem(db, itemId))?.rank).toBe(original?.rank);

    const beforeSnooze = (await getItem(db, itemId))?.updatedAt;
    const snoozedUntil = new Date(Date.now() + 14 * 86_400_000).toISOString();
    await appendEvent(db, {
      type: 'item.snooze',
      projectId: project.id,
      payload: { itemId, at: snoozedUntil },
    });
    expect((await getItem(db, itemId))?.updatedAt).toBe(snoozedUntil);
    await undoLast(db, project.id);
    expect((await getItem(db, itemId))?.updatedAt).toBe(beforeSnooze);
  });
});
