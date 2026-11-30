import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { generateKeyBetween } from 'fractional-indexing';
import { eventRecordSchema, type EventInputData, type EventRecord } from '@octo/shared';
import type { Db } from './client.js';
import { events, items } from './schema.js';
import { getInboxOrderMode } from './settings.js';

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

function rankForAppend(
  db: Db,
  projectId: string | null,
  parentId: string | null = null,
): string {
  const rows = db
    .select({ rank: items.rank })
    .from(items)
    .where(
      and(
        projectId === null ? isNull(items.projectId) : eq(items.projectId, projectId),
        parentId === null ? isNull(items.parentId) : eq(items.parentId, parentId),
      ),
    )
    .orderBy(items.rank)
    .all();

  return projectId === null
    ? generateKeyBetween(null, rows[0]?.rank ?? null)
    : generateKeyBetween(rows.at(-1)?.rank ?? null, null);
}

function rankForReorder(
  db: Db,
  payload: Extract<EventInputData, { type: 'item.reorder' }>['payload'],
  projectId: string | null,
  parentId: string | null,
): string {
  if (payload.rank !== undefined) return payload.rank;
  if (payload.beforeId === undefined && payload.afterId === undefined) {
    return rankForAppend(db, projectId, parentId);
  }
  const before = payload.beforeId == null ? null : rankOf(db, payload.beforeId);
  const after = payload.afterId == null ? null : rankOf(db, payload.afterId);
  return generateKeyBetween(before, after);
}

function inboxRankMaps(
  db: Db,
  payload: Extract<EventInputData, { type: 'item.reorder' }>['payload'],
  orderMode: 'chronological' | 'manual',
): { ranks: Record<string, string>; previousRanks: Record<string, string> } | null {
  const rows = db
    .select()
    .from(items)
    .where(and(isNull(items.projectId), isNull(items.parentId)))
    .orderBy(orderMode === 'manual' ? asc(items.rank) : desc(items.createdAt))
    .all();

  const previousRanks = Object.fromEntries(rows.map((row) => [row.id, row.rank]));
  const remaining = rows.map((row) => row.id).filter((id) => id !== payload.itemId);
  if (remaining.length === rows.length) return null;

  let insertAt: number;
  if (payload.beforeId != null) {
    const beforeIndex = remaining.indexOf(payload.beforeId);
    insertAt = beforeIndex < 0 ? -1 : beforeIndex + 1;
  } else if (payload.afterId != null) {
    insertAt = remaining.indexOf(payload.afterId);
  } else {
    insertAt = 0;
  }
  if (insertAt < 0 || insertAt > remaining.length) return null;

  const ordered = [
    ...remaining.slice(0, insertAt),
    payload.itemId,
    ...remaining.slice(insertAt),
  ];
  const ranks: Record<string, string> = {};
  let previous: string | null = null;
  for (const id of ordered) {
    const rank = generateKeyBetween(previous, null);
    ranks[id] = rank;
    previous = rank;
  }

  return { ranks, previousRanks };
}

export function prepareInput(db: Db, input: EventInputData): EventInputData {
  if (input.type === 'item.add') {
    const parentId = input.payload.parentId ?? null;
    const parent = parentId ? currentItem(db, parentId) : undefined;
    const projectId = parentId ? (parent?.projectId ?? null) : (input.projectId ?? null);
    return {
      ...input,
      projectId,
      payload: {
        ...input.payload,
        parentId,
        rank: input.payload.rank ?? rankForAppend(db, projectId, parentId),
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
    const item = currentItem(db, input.payload.itemId);
    const projectId = input.projectId ?? item?.projectId ?? null;
    const parentId = item?.parentId ?? null;
    if (projectId === null && input.payload.ranks === undefined) {
      const maps = inboxRankMaps(db, input.payload, getInboxOrderMode(db));
      if (maps) {
        return {
          ...input,
          projectId: null,
          payload: {
            ...input.payload,
            rank: maps.ranks[input.payload.itemId]!,
            ranks: maps.ranks,
            previousRank: maps.previousRanks[input.payload.itemId]!,
            previousRanks: maps.previousRanks,
          },
        };
      }
    }

    const previousRank = input.payload.previousRank ?? rankOf(db, input.payload.itemId);
    return {
      ...input,
      payload: {
        ...input.payload,
        rank: rankForReorder(db, input.payload, projectId, parentId),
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
        rank:
          input.payload.rank ??
          rankForAppend(db, input.payload.projectId, currentItem(db, input.payload.itemId)?.parentId ?? null),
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
          parentId: record.payload.parentId ?? null,
          kind: record.payload.kind,
          title: record.payload.title,
          body: record.payload.body,
          url: record.payload.url,
          tags: record.payload.tags,
          rank: record.payload.rank ?? rankForAppend(db, record.projectId, record.payload.parentId ?? null),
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

    case 'item.reorder': {
      const ranks = record.payload.ranks;
      if (ranks) {
        for (const [id, rank] of Object.entries(ranks)) {
          db.update(items).set({ rank, updatedAt: at }).where(eq(items.id, id)).run();
        }
      } else {
        db.update(items)
          .set({
            rank:
              record.payload.rank ??
              rankForAppend(
                db,
                record.projectId,
                currentItem(db, itemId)?.parentId ?? null,
              ),
            updatedAt: at,
          })
          .where(eq(items.id, itemId))
          .run();
      }
      break;
    }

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

    case 'item.purge':
      db.delete(items).where(eq(items.id, itemId)).run();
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
          rank:
            record.payload.rank ??
            rankForAppend(
              db,
              record.payload.projectId,
              currentItem(db, itemId)?.parentId ?? null,
            ),
          updatedAt: at,
        })
        .where(eq(items.id, itemId))
        .run();
      db.update(items)
        .set({ projectId: record.payload.projectId, updatedAt: at })
        .where(eq(items.parentId, itemId))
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
