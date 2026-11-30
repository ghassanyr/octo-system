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
  purgeExpiredChildren,
  redoLast,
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

  it('redoes the most recent undone action', () => {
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
      payload: { itemId, status: 'done', title: 'Ship it' },
    });
    expect(getItem(db, itemId)?.status).toBe('done');

    expect(undoLast(db, project.id)).not.toBeNull();
    expect(getItem(db, itemId)?.status).toBe('open');

    expect(redoLast(db, project.id)).not.toBeNull();
    expect(getItem(db, itemId)?.status).toBe('done');

    expect(undoLast(db, project.id)).not.toBeNull();
    expect(getItem(db, itemId)?.status).toBe('open');
    expect(redoLast(db, project.id)).not.toBeNull();
    expect(getItem(db, itemId)?.status).toBe('done');

    appendEvent(db, {
      type: 'item.edit',
      projectId: project.id,
      payload: { itemId, title: 'Ship it now' },
    });
    expect(redoLast(db, project.id)).toBeNull();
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

  it('inherits the parent project, hides with a deleted parent, and restores on undo', () => {
    const project = createProject(db, { name: 'Atlas', slug: 'atlas-nested' });
    const other = createProject(db, { name: 'Beacon', slug: 'beacon-nested' });
    const parentId = randomUUID();
    const childId = randomUUID();

    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: parentId, kind: 'task', title: 'Parent' },
    });
    const child = appendEvent(db, {
      type: 'item.add',
      projectId: other.id,
      payload: { itemId: childId, kind: 'task', title: 'Child', parentId },
    });

    expect(child.projectId).toBe(project.id);
    expect(getItem(db, childId)).toMatchObject({ parentId, projectId: project.id });

    appendEvent(db, {
      type: 'item.delete',
      projectId: project.id,
      payload: { itemId: parentId },
    });
    expect(listItems(db, { projectId: project.id })).toEqual([]);
    expect(getItem(db, childId)?.deletedAt).toBeNull();

    undoLast(db, project.id);
    expect(listItems(db, { projectId: project.id }).map((item) => item.title).sort()).toEqual([
      'Child',
      'Parent',
    ]);
  });

  it('moves children with their parent', () => {
    const project = createProject(db, { name: 'Alpha', slug: 'alpha-move' });
    const destination = createProject(db, { name: 'Beta', slug: 'beta-move' });
    const parentId = randomUUID();
    const childId = randomUUID();

    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: parentId, kind: 'task', title: 'Parent' },
    });
    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: childId, kind: 'task', title: 'Child', parentId },
    });

    appendEvent(db, {
      type: 'item.move',
      projectId: project.id,
      payload: { itemId: parentId, projectId: destination.id },
    });

    expect(getItem(db, parentId)?.projectId).toBe(destination.id);
    expect(getItem(db, childId)?.projectId).toBe(destination.id);
    expect(listItems(db, { projectId: project.id })).toEqual([]);
    expect(
      listItems(db, { projectId: destination.id }).map((item) => item.title).sort(),
    ).toEqual(['Child', 'Parent']);
  });

  it('keeps sub-items out of search, digest, and stale unless their parent matches', () => {
    const project = createProject(db, { name: 'Launch', slug: 'launch-nested' });
    const parentId = randomUUID();
    const childId = randomUUID();
    const now = new Date().toISOString();

    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: parentId, kind: 'task', title: 'Launch checklist' },
    });
    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: childId, kind: 'task', title: 'Pick venue', parentId },
    });

    db.update(items)
      .set({ updatedAt: '2000-01-01T00:00:00.000Z' })
      .where(eq(items.id, parentId))
      .run();
    db.update(items)
      .set({ updatedAt: '2000-01-01T00:00:00.000Z' })
      .where(eq(items.id, childId))
      .run();

    expect(getStaleItems(db, 14, now).map((item) => item.title)).toEqual([
      'Launch checklist',
    ]);
    expect(searchItems(db, 'Pick')).toEqual([]);
    expect(searchItems(db, 'Launch').map((item) => item.title).sort()).toEqual([
      'Launch checklist',
      'Pick venue',
    ]);

    appendEvent(db, {
      type: 'item.status',
      projectId: project.id,
      payload: {
        itemId: childId,
        status: 'done',
        title: 'Pick venue',
        previousStatus: 'open',
      },
    });
    expect(getDoneEntries(db, '2000-01-01T00:00:00.000Z', now)).toEqual([]);
  });

  it('purges children two weeks after the parent was deleted', () => {
    const project = createProject(db, { name: 'Purge', slug: 'purge-nested' });
    const parentId = randomUUID();
    const childId = randomUUID();

    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: parentId, kind: 'task', title: 'Parent' },
    });
    appendEvent(db, {
      type: 'item.add',
      projectId: project.id,
      payload: { itemId: childId, kind: 'task', title: 'Child', parentId },
    });
    appendEvent(
      db,
      {
        type: 'item.delete',
        projectId: project.id,
        payload: { itemId: parentId },
      },
      { createdAt: new Date(Date.now() - 15 * 86_400_000).toISOString() },
    );

    expect(purgeExpiredChildren(db)).toBe(1);
    expect(getItem(db, childId)).toBeNull();
    expect(getItem(db, parentId)).not.toBeNull();

    rebuildProjection(db);
    expect(getItem(db, childId)).toBeNull();
    expect(getItem(db, parentId)).not.toBeNull();

    expect(undoLast(db, project.id)).not.toBeNull();
    expect(getItem(db, parentId)?.deletedAt).toBeNull();
    expect(getItem(db, childId)).toBeNull();
  });
});
