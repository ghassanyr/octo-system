import { asc, eq, isNull, sql } from 'drizzle-orm';
import { generateKeyBetween } from 'fractional-indexing';
import { eventRecordSchema, type EventInputData, type EventRecord } from '@octo/shared';
import type { Db } from './client.js';
import { events, items } from './schema.js';

function currentItem(db: Db, itemId: string): typeof items.$inferSelect | undefined {
  return db.select().from(items).where(eq(items.id, itemId)).get();
}

function currentOf(db: Db, itemId: string): { projectId: string | null; rank: string } | null {
  const row = currentItem(db, itemId);
  return row ? { projectId: row.projectId, rank: row.rank } : null;
}

function rankOf(db: Db, itemId: string): string | null {
  return currentItem(db, itemId)?.rank ?? null;
}

function projectOf(db: Db, itemId: string): string | null {
  return currentItem(db, itemId)?.projectId ?? null;
}

function rankForAppend(db: Db, projectId: string | null): string {
  const row = db
    .select({ rank: items.rank })
    .from(items)
    .where(projectId === null ? isNull(items.projectId) : eq(items.projectId, projectId))
    .orderBy(items.rank)
    .all()
    .at(-1);
  return generateKeyBetween(row?.rank ?? null, null);
}

function rankForReorder(
  db: Db,
  payload: Extract<EventInputData, { type: 'item.reorder' }>['payload'],
  projectId: string | null,
): string {
  if (payload.rank !== undefined) return payload.rank;
  if (payload.beforeId === undefined && payload.afterId === undefined) {
    return rankForAppend(db, projectId);
  }
  const before = payload.beforeId == null ? null : rankOf(db, payload.beforeId);
  const after = payload.afterId == null ? null : rankOf(db, payload.afterId);
  return generateKeyBetween(before, after);
}

export function prepareInput(db: Db, input: EventInputData): EventInputData {
  if (input.type === 'item.add') {
    return {
      ...input,
      payload: {
        ...input.payload,
        rank: input.payload.rank ?? rankForAppend(db, input.projectId ?? null),
      },
    };
  }

  if (input.type === 'item.status') {
    const previousStatus =
      input.payload.previousStatus ?? currentItem(db, input.payload.itemId)?.status;
    return {
      ...input,
      payload: {
        ...input.payload,
        ...(previousStatus ? { previousStatus } : {}),
      },
    };
  }

  if (input.type === 'item.reorder') {
    const previousRank = input.payload.previousRank ?? rankOf(db, input.payload.itemId);
    return {
      ...input,
      payload: {
        ...input.payload,
        rank: rankForReorder(db, input.payload, input.projectId ?? projectOf(db, input.payload.itemId)),
        ...(previousRank ? { previousRank } : {}),
      },
    };
  }

  if (input.type === 'item.edit') {
    const current = currentItem(db, input.payload.itemId);
    if (!current || input.payload.previous !== undefined) return input;
    return {
      ...input,
      payload: {
        ...input.payload,
        previous: {
          title: current.title,
          body: current.body,
          url: current.url,
          tags: current.tags,
        },
      },
    };
  }

  if (input.type === 'item.snooze') {
    const previousUpdatedAt =
      input.payload.previousUpdatedAt ?? currentItem(db, input.payload.itemId)?.updatedAt;
    return {
      ...input,
      payload: {
        ...input.payload,
        ...(previousUpdatedAt ? { previousUpdatedAt } : {}),
      },
    };
  }

  if (input.type === 'item.move') {
    const current = currentOf(db, input.payload.itemId);
    return {
      ...input,
      payload: {
        ...input.payload,
        previousProjectId: input.payload.previousProjectId ?? current?.projectId ?? null,
        previousRank: input.payload.previousRank ?? current?.rank,
        rank: input.payload.rank ?? rankForAppend(db, input.payload.projectId),
      },
    };
  }

  return input;
}

export function applyEvent(db: Db, record: EventRecord): void {
  const at = record.createdAt;
  const itemId = 'itemId' in record.payload ? record.payload.itemId : null;
  if (itemId === null) return;

  switch (record.type) {
    case 'item.add':
      db.insert(items)
        .values({
          id: record.payload.itemId,
          projectId: record.projectId,
          kind: record.payload.kind,
          title: record.payload.title,
          body: record.payload.body,
          url: record.payload.url,
          tags: record.payload.tags,
          rank: record.payload.rank ?? rankForAppend(db, record.projectId),
          status: 'open',
          createdAt: at,
          updatedAt: at,
          completedAt: null,
          deletedAt: null,
        })
        .run();
      break;

    case 'item.status':
      db.update(items)
        .set({
          status: record.payload.status,
          updatedAt: at,
          completedAt: record.payload.status === 'done' ? at : null,
        })
        .where(eq(items.id, itemId))
        .run();
      break;

    case 'item.reorder':
      db.update(items)
        .set({ rank: record.payload.rank ?? rankForAppend(db, record.projectId), updatedAt: at })
        .where(eq(items.id, itemId))
        .run();
      break;

    case 'item.edit': {
      const update: Partial<typeof items.$inferInsert> = { updatedAt: at };
      if (record.payload.title !== undefined) update.title = record.payload.title;
      if (record.payload.body !== undefined) update.body = record.payload.body;
      if (record.payload.url !== undefined) update.url = record.payload.url;
      if (record.payload.tags !== undefined) update.tags = record.payload.tags;
      db.update(items).set(update).where(eq(items.id, itemId)).run();
      break;
    }

    case 'item.delete':
      db.update(items).set({ deletedAt: at, updatedAt: at }).where(eq(items.id, itemId)).run();
      break;

    case 'item.restore':
      db.update(items).set({ deletedAt: null, updatedAt: at }).where(eq(items.id, itemId)).run();
      break;

    case 'item.snooze':
      db.update(items)
        .set({ updatedAt: record.payload.at ?? at })
        .where(eq(items.id, itemId))
        .run();
      break;

    case 'item.move':
      db.update(items)
        .set({
          projectId: record.payload.projectId,
          rank: record.payload.rank ?? rankForAppend(db, record.payload.projectId),
          updatedAt: at,
        })
        .where(eq(items.id, itemId))
        .run();
      break;

    case 'undo':
      break;
  }
}

export function rebuildProjection(db: Db): void {
  db.delete(items).run();

  const rows = db
    .select()
    .from(events)
    .orderBy(asc(events.createdAt), asc(sql`events.rowid`))
    .all();
  for (const row of rows) {
    applyEvent(db, eventRecordSchema.parse(row));
  }
}
