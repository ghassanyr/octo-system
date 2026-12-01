import { generateKeyBetween } from 'fractional-indexing';
import {
  eventInputSchema,
  eventRecordSchema,
  itemSchema,
  projectSchema,
  snapshotSchema,
  type EventInput,
  type EventInputData,
  type EventRecord,
  type Item,
  type OrderMode,
  type Project,
  type ProjectPatch,
  type Snapshot,
} from '@octo/shared';
import type { EventRow, OctoDatabase } from './db';
import {
  getInboxOrderMode,
  getProjectOrder,
  setInboxOrderMode,
  setProjectOrder,
} from './settings';

export interface CreateProjectInput {
  name: string;
  slug: string;
  description?: string | null;
  id?: string;
  createdAt?: string;
}

export interface AppendEventOptions {
  isUndo?: boolean;
  undoneEventId?: string;
  createdAt?: string;
  id?: string;
}

export interface ListItemsOptions {
  projectId?: string | null;
  includeDeleted?: boolean;
  orderMode?: OrderMode;
}

export interface DoneEntry {
  itemId: string;
  title: string;
  completedAt: string;
}

function newId(): string {
  return crypto.randomUUID();
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function bySeqAsc(a: EventRow, b: EventRow): number {
  return (a.seq ?? 0) - (b.seq ?? 0);
}

function bySeqDesc(a: EventRow, b: EventRow): number {
  return (b.seq ?? 0) - (a.seq ?? 0);
}

function matchesProject(projectId: string | null, scope?: string | null): boolean {
  return scope === undefined || projectId === scope;
}

async function eventRows(db: OctoDatabase): Promise<EventRow[]> {
  return (await db.events.toArray()).sort(bySeqAsc);
}

export async function createProject(
  db: OctoDatabase,
  input: CreateProjectInput,
): Promise<Project> {
  const record = projectSchema.parse({
    id: input.id ?? newId(),
    name: input.name,
    slug: input.slug,
    description: input.description ?? null,
    status: 'active',
    orderMode: 'chronological',
    createdAt: input.createdAt ?? new Date().toISOString(),
    archivedAt: null,
    deletedAt: null,
  });
  await db.projects.add(record);
  return record;
}

export async function listProjects(
  db: OctoDatabase,
  options: { includeDeleted?: boolean } = {},
): Promise<Project[]> {
  const rows = (await db.projects.toArray())
    .filter((project) => options.includeDeleted || project.deletedAt === null)
    .map((project) => projectSchema.parse(project))
    .sort((a, b) => compareText(a.createdAt, b.createdAt));

  const order = await getProjectOrder(db);
  if (!order.length) return rows;

  const byId = new Map(rows.map((project) => [project.id, project]));
  const ordered: Project[] = [];
  const seen = new Set<string>();

  for (const id of order) {
    const project = byId.get(id);
    if (project && !seen.has(id)) {
      ordered.push(project);
      seen.add(id);
    }
  }

  return [...ordered, ...rows.filter((project) => !seen.has(project.id))];
}

export async function reorderProjects(
  db: OctoDatabase,
  projectIds: string[],
): Promise<Project[]> {
  const existing = (await listProjects(db)).map((project) => project.id);
  const known = new Set(existing);
  const requested = [...new Set(projectIds)].filter((id) => known.has(id));
  const requestedSet = new Set(requested);
  const rest = existing.filter((id) => !requestedSet.has(id));
  await setProjectOrder(db, [...requested, ...rest]);
  return listProjects(db);
}

export async function getProject(db: OctoDatabase, id: string): Promise<Project | null> {
  const row = await db.projects.get(id);
  if (!row || row.deletedAt !== null) return null;
  return projectSchema.parse(row);
}

export async function getProjectBySlug(
  db: OctoDatabase,
  slug: string,
): Promise<Project | null> {
  const row = await db.projects.where('slug').equals(slug).first();
  if (!row || row.deletedAt !== null) return null;
  return projectSchema.parse(row);
}

export async function updateProject(
  db: OctoDatabase,
  id: string,
  patch: ProjectPatch,
): Promise<Project> {
  const current = await getProject(db, id);
  if (!current) throw new Error('Project not found');

  const next = { ...current };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.description !== undefined) next.description = patch.description;
  if (patch.orderMode !== undefined) next.orderMode = patch.orderMode;

  const parsed = projectSchema.parse(next);
  await db.projects.put(parsed);
  return parsed;
}

export async function restoreProject(db: OctoDatabase, projectId: string): Promise<Project> {
  const current = await getProject(db, projectId);
  if (!current) throw new Error('Project not found');

  const parsed = projectSchema.parse({
    ...current,
    status: 'active',
    archivedAt: null,
  });
  await db.projects.put(parsed);
  return parsed;
}

export async function setOrderMode(
  db: OctoDatabase,
  projectId: string,
  orderMode: OrderMode,
): Promise<Project> {
  return updateProject(db, projectId, { orderMode });
}

export async function archiveProject(
  db: OctoDatabase,
  projectId: string,
): Promise<Project> {
  const current = await getProject(db, projectId);
  if (!current) throw new Error('Project not found');

  const parsed = projectSchema.parse({
    ...current,
    status: 'archived',
    archivedAt: new Date().toISOString(),
  });
  await db.projects.put(parsed);
  return parsed;
}

export async function deleteProject(
  db: OctoDatabase,
  projectId: string,
): Promise<Project | null> {
  const project = await getProject(db, projectId);
  if (!project) return null;

  const at = new Date().toISOString();
  const archivedAt = project.archivedAt ?? at;
  const parsed = projectSchema.parse({
    ...project,
    status: 'archived',
    archivedAt,
    deletedAt: at,
  });
  await db.projects.put(parsed);
  return parsed;
}

async function currentItem(db: OctoDatabase, itemId: string): Promise<Item | null> {
  const row = await db.items.get(itemId);
  return row ? itemSchema.parse(row) : null;
}

async function currentOf(
  db: OctoDatabase,
  itemId: string,
): Promise<{ projectId: string | null; rank: string } | null> {
  const row = await currentItem(db, itemId);
  return row ? { projectId: row.projectId, rank: row.rank } : null;
}

async function rankOf(db: OctoDatabase, itemId: string): Promise<string | null> {
  return (await currentItem(db, itemId))?.rank ?? null;
}

async function rankForAppend(
  db: OctoDatabase,
  projectId: string | null,
  parentId: string | null = null,
): Promise<string> {
  const rows = (await db.items.toArray())
    .filter((item) => item.projectId === projectId && item.parentId === parentId)
    .map((item) => item.rank)
    .sort(compareText);

  return projectId === null
    ? generateKeyBetween(null, rows[0] ?? null)
    : generateKeyBetween(rows.at(-1) ?? null, null);
}

async function rankForReorder(
  db: OctoDatabase,
  payload: Extract<EventInputData, { type: 'item.reorder' }>['payload'],
  projectId: string | null,
  parentId: string | null,
): Promise<string> {
  if (payload.rank !== undefined) return payload.rank;
  if (payload.beforeId === undefined && payload.afterId === undefined) {
    return rankForAppend(db, projectId, parentId);
  }
  const before = payload.beforeId == null ? null : await rankOf(db, payload.beforeId);
  const after = payload.afterId == null ? null : await rankOf(db, payload.afterId);
  return generateKeyBetween(before, after);
}

async function inboxRankMaps(
  db: OctoDatabase,
  payload: Extract<EventInputData, { type: 'item.reorder' }>['payload'],
  orderMode: OrderMode,
): Promise<{
  ranks: Record<string, string>;
  previousRanks: Record<string, string>;
} | null> {
  const rows = (await db.items.toArray())
    .filter((item) => item.projectId === null && item.parentId === null)
    .sort((a, b) =>
      orderMode === 'manual'
        ? compareText(a.rank, b.rank)
        : compareText(b.createdAt, a.createdAt),
    );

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

export async function prepareInput(
  db: OctoDatabase,
  input: EventInputData,
): Promise<EventInputData> {
  if (input.type === 'item.add') {
    const parentId = input.payload.parentId ?? null;
    const parent = parentId ? await currentItem(db, parentId) : undefined;
    const projectId = parentId ? (parent?.projectId ?? null) : (input.projectId ?? null);
    return {
      ...input,
      projectId,
      payload: {
        ...input.payload,
        parentId,
        rank:
          input.payload.rank ??
          (await rankForAppend(db, projectId, parentId)),
      },
    };
  }

  if (input.type === 'item.status') {
    const previousStatus =
      input.payload.previousStatus ?? (await currentItem(db, input.payload.itemId))?.status;
    return {
      ...input,
      payload: {
        ...input.payload,
        ...(previousStatus ? { previousStatus } : {}),
      },
    };
  }

  if (input.type === 'item.reorder') {
    const item = await currentItem(db, input.payload.itemId);
    const projectId = input.projectId ?? item?.projectId ?? null;
    const parentId = item?.parentId ?? null;
    if (projectId === null && input.payload.ranks === undefined) {
      const maps = await inboxRankMaps(db, input.payload, await getInboxOrderMode(db));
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

    const previousRank =
      input.payload.previousRank ?? (await rankOf(db, input.payload.itemId));
    return {
      ...input,
      payload: {
        ...input.payload,
        rank: await rankForReorder(db, input.payload, projectId, parentId),
        ...(previousRank ? { previousRank } : {}),
      },
    };
  }

  if (input.type === 'item.edit') {
    const current = await currentItem(db, input.payload.itemId);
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
      input.payload.previousUpdatedAt ??
      (await currentItem(db, input.payload.itemId))?.updatedAt;
    return {
      ...input,
      payload: {
        ...input.payload,
        ...(previousUpdatedAt ? { previousUpdatedAt } : {}),
      },
    };
  }

  if (input.type === 'item.move') {
    const item = await currentItem(db, input.payload.itemId);
    const current = item ? { projectId: item.projectId, rank: item.rank } : null;
    return {
      ...input,
      payload: {
        ...input.payload,
        previousProjectId: input.payload.previousProjectId ?? current?.projectId ?? null,
        previousRank: input.payload.previousRank ?? current?.rank,
        rank:
          input.payload.rank ??
          (await rankForAppend(db, input.payload.projectId, item?.parentId ?? null)),
      },
    };
  }

  return input;
}

export async function applyEvent(db: OctoDatabase, record: EventRecord): Promise<void> {
  const at = record.createdAt;
  const itemId = 'itemId' in record.payload ? record.payload.itemId : null;
  if (itemId === null) return;

  switch (record.type) {
    case 'item.add': {
      const parentId = record.payload.parentId ?? null;
      const item = itemSchema.parse({
        id: record.payload.itemId,
        projectId: record.projectId,
        parentId,
        kind: record.payload.kind,
        title: record.payload.title,
        body: record.payload.body,
        url: record.payload.url,
        tags: record.payload.tags,
        rank:
          record.payload.rank ??
          (await rankForAppend(db, record.projectId, parentId)),
        status: 'open',
        createdAt: at,
        updatedAt: at,
        completedAt: null,
        deletedAt: null,
      });
      await db.items.add(item);
      break;
    }

    case 'item.status':
      await db.items.update(itemId, {
        status: record.payload.status,
        updatedAt: at,
        completedAt: record.payload.status === 'done' ? at : null,
      });
      break;

    case 'item.reorder': {
      const ranks = record.payload.ranks;
      if (ranks) {
        for (const [id, rank] of Object.entries(ranks)) {
          await db.items.update(id, { rank, updatedAt: at });
        }
      } else {
        const parentId = (await currentItem(db, itemId))?.parentId ?? null;
        await db.items.update(itemId, {
          rank:
            record.payload.rank ??
            (await rankForAppend(db, record.projectId, parentId)),
          updatedAt: at,
        });
      }
      break;
    }

    case 'item.edit': {
      const update: Partial<Item> = { updatedAt: at };
      if (record.payload.title !== undefined) update.title = record.payload.title;
      if (record.payload.body !== undefined) update.body = record.payload.body;
      if (record.payload.url !== undefined) update.url = record.payload.url;
      if (record.payload.tags !== undefined) update.tags = record.payload.tags;
      await db.items.update(itemId, update);
      break;
    }

    case 'item.delete':
      await db.items.update(itemId, { deletedAt: at, updatedAt: at });
      break;

    case 'item.restore':
      await db.items.update(itemId, { deletedAt: null, updatedAt: at });
      break;

    case 'item.purge':
      await db.items.delete(itemId);
      break;

    case 'item.snooze':
      await db.items.update(itemId, { updatedAt: record.payload.at ?? at });
      break;

    case 'item.move': {
      const parentId = (await currentItem(db, itemId))?.parentId ?? null;
      await db.items.update(itemId, {
        projectId: record.payload.projectId,
        rank:
          record.payload.rank ??
          (await rankForAppend(db, record.payload.projectId, parentId)),
        updatedAt: at,
      });
      await db.items
        .where('parentId')
        .equals(itemId)
        .modify({ projectId: record.payload.projectId, updatedAt: at });
      break;
    }

    case 'undo':
      break;
  }
}

export async function rebuildProjection(db: OctoDatabase): Promise<void> {
  await db.items.clear();

  const rows = await db.events.orderBy('seq').toArray();
  for (const row of rows) {
    await applyEvent(db, eventRecordSchema.parse(row));
  }
}

function itemIdOf(input: EventInputData): string | null {
  switch (input.type) {
    case 'undo':
      return null;
    default:
      return input.payload.itemId;
  }
}

async function appendEventInTransaction(
  db: OctoDatabase,
  input: EventInputData,
  options: AppendEventOptions,
): Promise<EventRecord> {
  const prepared = await prepareInput(db, input);

  const record = eventRecordSchema.parse({
    id: options.id ?? newId(),
    projectId: prepared.projectId ?? null,
    itemId: itemIdOf(prepared),
    type: prepared.type,
    payload: prepared.payload,
    createdAt: options.createdAt ?? new Date().toISOString(),
    isUndo: options.isUndo ?? false,
    undoneEventId: options.undoneEventId ?? null,
  });

  await db.events.add(record);
  await applyEvent(db, record);

  if (record.type === 'item.reorder' && record.projectId === null && !options.isUndo) {
    await setInboxOrderMode(db, 'manual');
  }

  return record;
}

export async function appendEvent(
  db: OctoDatabase,
  input: EventInput,
  options: AppendEventOptions = {},
): Promise<EventRecord> {
  const parsed = eventInputSchema.parse(input);
  return db.transaction('rw', db.events, db.items, db.settings, async () =>
    appendEventInTransaction(db, parsed, options),
  );
}

function inverseOf(event: EventRecord): EventInput | null {
  const itemId = 'itemId' in event.payload ? event.payload.itemId : null;
  if (itemId === null) return null;

  switch (event.type) {
    case 'item.add':
      return { type: 'item.delete', projectId: event.projectId, payload: { itemId } };
    case 'item.delete':
      return { type: 'item.restore', projectId: event.projectId, payload: { itemId } };
    case 'item.restore':
      return { type: 'item.delete', projectId: event.projectId, payload: { itemId } };
    case 'item.purge':
      return null;
    case 'item.status':
      return {
        type: 'item.status',
        projectId: event.projectId,
        payload: {
          itemId,
          status: event.payload.previousStatus ?? 'open',
          title: event.payload.title,
        },
      };
    case 'item.reorder': {
      const { previousRank, previousRanks } = event.payload;
      if (!previousRank && !previousRanks) return null;
      return {
        type: 'item.reorder',
        projectId: event.projectId,
        payload: {
          itemId,
          ...(previousRank ? { rank: previousRank } : {}),
          ...(previousRanks ? { ranks: previousRanks } : {}),
        },
      };
    }
    case 'item.edit':
      return event.payload.previous
        ? {
            type: 'item.edit',
            projectId: event.projectId,
            payload: { itemId, ...event.payload.previous },
          }
        : null;
    case 'item.snooze':
      return event.payload.previousUpdatedAt
        ? {
            type: 'item.snooze',
            projectId: event.projectId,
            payload: { itemId, at: event.payload.previousUpdatedAt },
          }
        : null;
    case 'item.move':
      return {
        type: 'item.move',
        projectId: event.projectId,
        payload: {
          itemId,
          projectId: event.payload.previousProjectId ?? null,
          rank: event.payload.previousRank,
        },
      };
    case 'undo':
      return null;
  }
}

export async function undoLast(
  db: OctoDatabase,
  projectId?: string | null,
): Promise<EventRecord | null> {
  return db.transaction('rw', db.events, db.items, db.settings, async () => {
    const rows = (await eventRows(db))
      .filter(
        (row) =>
          !row.isUndo &&
          row.undoneEventId === null &&
          matchesProject(row.projectId, projectId),
      )
      .sort(bySeqDesc);

    for (const row of rows) {
      const last = eventRecordSchema.parse(row);
      const inverse = inverseOf(last);
      if (!inverse) continue;

      const undoEvent = await appendEventInTransaction(
        db,
        eventInputSchema.parse({ ...inverse, projectId: last.projectId }),
        { isUndo: true },
      );

      if (row.seq !== undefined) {
        await db.events.update(row.seq, { undoneEventId: undoEvent.id });
      }
      return undoEvent;
    }

    return null;
  });
}

export async function redoLast(
  db: OctoDatabase,
  projectId?: string | null,
): Promise<EventRecord | null> {
  return db.transaction('rw', db.events, db.items, db.settings, async () => {
    const rows = await eventRows(db);
    const latest = rows
      .filter((row) => matchesProject(row.projectId, projectId))
      .at(-1);

    if (!latest || !latest.isUndo || latest.undoneEventId) return null;

    const undoEvent = eventRecordSchema.parse(latest);
    const originalRow = rows
      .filter((row) => row.undoneEventId === undoEvent.id)
      .sort(bySeqDesc)[0];
    if (!originalRow) return null;

    const original = eventRecordSchema.parse(originalRow);
    const redoEvent = await appendEventInTransaction(
      db,
      eventInputSchema.parse({
        type: original.type,
        projectId: original.projectId,
        payload: original.payload,
      }),
      {},
    );

    if (latest.seq !== undefined) {
      await db.events.update(latest.seq, { undoneEventId: redoEvent.id });
    }
    return redoEvent;
  });
}

export async function listItems(
  db: OctoDatabase,
  options: ListItemsOptions = {},
): Promise<Item[]> {
  const orderMode =
    options.orderMode ??
    (options.projectId === null ? await getInboxOrderMode(db) : undefined);

  const rows = (await db.items.toArray())
    .filter((item) => {
      if (options.projectId !== undefined && item.projectId !== options.projectId) {
        return false;
      }
      return options.includeDeleted || item.deletedAt === null;
    })
    .map((item) => itemSchema.parse(item))
    .sort((a, b) => {
      if (orderMode === 'manual') {
        return compareText(a.rank, b.rank) || compareText(a.id, b.id);
      }
      return compareText(b.createdAt, a.createdAt) || compareText(a.id, b.id);
    });

  if (options.includeDeleted) return rows;

  const liveParentIds = new Set(
    rows.filter((row) => row.parentId === null).map((row) => row.id),
  );
  return rows.filter((row) => row.parentId === null || liveParentIds.has(row.parentId));
}

export async function getItem(db: OctoDatabase, id: string): Promise<Item | null> {
  const row = await db.items.get(id);
  return row ? itemSchema.parse(row) : null;
}

export async function searchItems(
  db: OctoDatabase,
  query: string,
  projectId?: string | null,
): Promise<Item[]> {
  const needle = query.toLowerCase();
  const includes = (value: string | null | undefined) =>
    typeof value === 'string' && value.toLowerCase().includes(needle);

  const items = (await db.items.toArray()).map((item) => itemSchema.parse(item));
  const direct = items.filter(
    (item) =>
      matchesProject(item.projectId, projectId) &&
      item.deletedAt === null &&
      item.parentId === null &&
      (includes(item.title) || includes(item.body) || includes(item.url)),
  );

  const referencedIds = new Set(
    (await eventRows(db))
      .filter(
        (event) =>
          matchesProject(event.projectId, projectId) &&
          JSON.stringify(event.payload).toLowerCase().includes(needle),
      )
      .map((event) => event.itemId)
      .filter((id): id is string => id !== null),
  );

  const referenced = items.filter(
    (item) =>
      referencedIds.has(item.id) &&
      item.deletedAt === null &&
      item.parentId === null,
  );

  const byId = new Map([...direct, ...referenced].map((item) => [item.id, item]));
  const matchedParents = [...byId.values()];
  if (!matchedParents.length) return [];

  const parentIds = new Set(matchedParents.map((item) => item.id));
  for (const item of items) {
    if (
      item.deletedAt === null &&
      item.parentId !== null &&
      parentIds.has(item.parentId)
    ) {
      byId.set(item.id, item);
    }
  }

  return [...byId.values()].sort(
    (a, b) => compareText(b.updatedAt, a.updatedAt) || compareText(a.id, b.id),
  );
}

export async function getDoneEntries(
  db: OctoDatabase,
  from: string,
  to: string,
): Promise<DoneEntry[]> {
  const entries = (await eventRows(db))
    .filter(
      (row) =>
        row.createdAt >= from &&
        row.createdAt <= to &&
        !row.isUndo &&
        row.undoneEventId === null,
    )
    .flatMap((row) => {
      const event = eventRecordSchema.parse(row);
      if (event.type !== 'item.status' || event.payload.status !== 'done') return [];
      return [
        {
          itemId: event.itemId ?? event.payload.itemId,
          title: event.payload.title,
          completedAt: event.createdAt,
        },
      ];
    });

  if (!entries.length) return [];

  const ids = new Set(entries.map((entry) => entry.itemId));
  const topLevelIds = new Set(
    (await db.items.toArray())
      .filter((item) => ids.has(item.id) && item.parentId === null)
      .map((item) => item.id),
  );

  return entries.filter((entry) => topLevelIds.has(entry.itemId));
}

export async function purgeExpiredChildren(
  db: OctoDatabase,
  now = new Date(),
  retentionDays = 14,
): Promise<number> {
  return db.transaction('rw', db.events, db.items, db.settings, async () => {
    const cutoff = new Date(now.getTime() - retentionDays * 86_400_000).toISOString();
    const items = await db.items.toArray();
    const parentIds = new Set(
      items
        .filter(
          (item) =>
            item.parentId === null &&
            item.deletedAt !== null &&
            item.deletedAt < cutoff,
        )
        .map((item) => item.id),
    );

    if (!parentIds.size) return 0;

    const children = items.filter(
      (item) => item.parentId !== null && parentIds.has(item.parentId),
    );

    for (const child of children) {
      await appendEventInTransaction(
        db,
        eventInputSchema.parse({
          type: 'item.purge',
          projectId: child.projectId,
          payload: { itemId: child.id },
        }),
        {},
      );
    }

    return children.length;
  });
}

export async function getStaleItems(
  db: OctoDatabase,
  days: number,
  now: string,
): Promise<Item[]> {
  const cutoff = new Date(new Date(now).getTime() - days * 86_400_000).toISOString();
  return (await db.items.toArray())
    .filter(
      (item) =>
        item.deletedAt === null &&
        item.parentId === null &&
        item.status !== 'done' &&
        item.updatedAt < cutoff,
    )
    .map((item) => itemSchema.parse(item))
    .sort((a, b) => compareText(a.updatedAt, b.updatedAt));
}

export async function getExportData(
  db: OctoDatabase,
): Promise<Omit<Snapshot, 'version' | 'exportedAt'>> {
  return {
    projects: (await db.projects.toArray())
      .map((project) => projectSchema.parse(project))
      .sort((a, b) => compareText(a.createdAt, b.createdAt)),
    items: (await db.items.toArray())
      .map((item) => itemSchema.parse(item))
      .sort((a, b) => compareText(a.rank, b.rank)),
    events: (await eventRows(db)).map((event) => eventRecordSchema.parse(event)),
    settings: (await db.settings.toArray())
      .map((setting) => ({ key: setting.key, value: setting.value }))
      .sort((a, b) => compareText(a.key, b.key)),
  };
}

export async function importSnapshot(
  db: OctoDatabase,
  input: unknown,
): Promise<Snapshot> {
  const snapshot = snapshotSchema.parse(input);

  await db.transaction(
    'rw',
    db.projects,
    db.items,
    db.events,
    db.settings,
    async () => {
      await db.items.clear();
      await db.events.clear();
      await db.settings.clear();
      await db.projects.clear();

      if (snapshot.projects.length) await db.projects.bulkAdd(snapshot.projects);
      if (snapshot.events.length) await db.events.bulkAdd(snapshot.events);
      if (snapshot.settings.length) await db.settings.bulkAdd(snapshot.settings);

      await rebuildProjection(db);
    },
  );

  return snapshot;
}
