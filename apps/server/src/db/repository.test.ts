import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, type DatabaseHandle, type Db } from './client.js';
import {
  appendEvent,
  createProject,
  getDoneEntries,
  getItem,
  getStaleItems,
  listItems,
  searchItems,
  setOrderMode,
  undoLast,
} from './repository.js';
import { rebuildProjection } from './projection.js';
import { items } from './schema.js';
import { eq } from 'drizzle-orm';

let handle: DatabaseHandle;
let db: Db;

beforeEach(() => {
  handle = createDatabase(':memory:');
  db = handle.db;
});

afterEach(() => {
  handle.close();
});

describe('event log and projection', () => {
  it('folds events into item state and rebuilds identically', () => {
    const project = createProject(db, { name: 'Alpha', slug: 'alpha' });
    const itemId = randomUUID();

    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId, kind: 'task', title: 'Write docs', tags: ['docs'] },
    });
    appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId, status: 'doing', title: 'Write docs', previousStatus: 'open' },
    });
    appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId, status: 'done', title: 'Write docs', previousStatus: 'doing' },
    });

    const item = getItem(db, itemId);
    expect(item).toMatchObject({ title: 'Write docs', status: 'done', tags: ['docs'] });
    expect(item?.completedAt).toBeTruthy();

    const before = listItems(db, { projectId: project.id });
    rebuildProjection(db);
    expect(listItems(db, { projectId: project.id })).toEqual(before);
  });

  it('keeps manual order stable across a rebuild without changing timestamps', () => {
    const project = createProject(db, { name: 'Beta', slug: 'beta' });
    setOrderMode(db, project.id, 'manual');

    const ids = ['A', 'B', 'C'].map((title) => {
      const itemId = randomUUID();
      appendEvent(db, {
        type: 'item.add',
        projectId: project.id,
        payload: { itemId, kind: 'task', title },
      });
      return itemId;
    });

    const [a, b, c] = ids as [string, string, string];
    appendEvent(db, {
      type: 'item.reorder',
      projectId: project.id,
      payload: { itemId: c, beforeId: a, afterId: b },
    });

    const ordered = () =>
      listItems(db, { projectId: project.id, orderMode: 'manual' }).map((item) => item.title);

    expect(ordered()).toEqual(['A', 'C', 'B']);
    const timestamps = listItems(db, { projectId: project.id }).map((item) => item.createdAt);

    rebuildProjection(db);
    expect(ordered()).toEqual(['A', 'C', 'B']);
    expect(listItems(db, { projectId: project.id }).map((item) => item.createdAt)).toEqual(
      timestamps,
    );
  });

  it('undoes successive actions rather than repeating the same undo', () => {
    const project = createProject(db, { name: 'Gamma', slug: 'gamma' });
    const ids = ['first', 'second'].map((title) => {
      const itemId = randomUUID();
      appendEvent(db, {
        type: 'item.add',
        projectId: project.id,
        payload: { itemId, kind: 'task', title },
      });
      return itemId;
    });

    expect(undoLast(db, project.id)).not.toBeNull();
    expect(getItem(db, ids[1]!)?.deletedAt).toBeTruthy();
    expect(getItem(db, ids[0]!)?.deletedAt).toBeNull();

    expect(undoLast(db, project.id)).not.toBeNull();
    expect(getItem(db, ids[0]!)?.deletedAt).toBeTruthy();
  });

  it('restores status and order from generated undo metadata', () => {
    const project = createProject(db, { name: 'Epsilon', slug: 'epsilon' });
    setOrderMode(db, project.id, 'manual');

    const [a, b, c] = ['A', 'B', 'C'].map((title) => {
      const itemId = randomUUID();
      appendEvent(db, {
        type: 'item.add',
        projectId: project.id,
        payload: { itemId, kind: 'task', title },
      });
      return itemId;
    });

    const ordered = () =>
      listItems(db, { projectId: project.id, orderMode: 'manual' }).map((item) => item.title);

    appendEvent(db, {
      type: 'item.reorder',
      projectId: project.id,
      payload: { itemId: c!, beforeId: a!, afterId: b! },
    });
    expect(ordered()).toEqual(['A', 'C', 'B']);

    expect(undoLast(db, project.id)).not.toBeNull();
    expect(ordered()).toEqual(['A', 'B', 'C']);

    appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId: a!, status: 'doing', title: 'A' },
    });
    expect(getItem(db, a!)?.status).toBe('doing');

    expect(undoLast(db, project.id)).not.toBeNull();
    expect(getItem(db, a!)?.status).toBe('open');
  });

  it('finds completed work in a date range and surfaces stale items', () => {
    const project = createProject(db, { name: 'Delta', slug: 'delta' });
    const itemId = randomUUID();
    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId, kind: 'task', title: 'Ship it' },
    });
    appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: { itemId, status: 'done', title: 'Ship it', previousStatus: 'open' },
    });

    const now = new Date().toISOString();
    expect(getDoneEntries(db, '2000-01-01T00:00:00.000Z', now)).toMatchObject([
      { title: 'Ship it' },
    ]);

    expect(undoLast(db, project.id)).not.toBeNull();
    expect(getDoneEntries(db, '2000-01-01T00:00:00.000Z', now)).toEqual([]);

    const staleId = randomUUID();
    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: staleId, kind: 'task', title: 'Old task' },
    });
    db.update(items)
      .set({ updatedAt: '2000-01-01T00:00:00.000Z' })
      .where(eq(items.id, staleId))
      .run();

    expect(getStaleItems(db, 14, now).map((item) => item.title)).toEqual(['Old task']);
    expect(searchItems(db, 'Ship').map((item) => item.title)).toEqual(['Ship it']);
  });
});
