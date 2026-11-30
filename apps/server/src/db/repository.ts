import { randomUUID } from 'node:crypto';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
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
import type { Db } from './client.js';
import { applyEvent, prepareInput, rebuildProjection } from './projection.js';
import { events, items, projects, settings } from './schema.js';
import {
  getInboxOrderMode,
  getProjectOrder,
  setInboxOrderMode,
  setProjectOrder,
} from './settings.js';

export interface CreateProjectInput {
  name: string;
  slug: string;
  description?: string | null;
  id?: string;
  createdAt?: string;
}

export function createProject(db: Db, input: CreateProjectInput): Project {
  const record = {
    id: input.id ?? randomUUID(),
    name: input.name,
    slug: input.slug,
    description: input.description ?? null,
    status: 'active' as const,
    orderMode: 'chronological' as const,
    createdAt: input.createdAt ?? new Date().toISOString(),
    archivedAt: null,
    deletedAt: null,
  };
  db.insert(projects).values(record).run();
  return projectSchema.parse(record);
}

export function listProjects(db: Db, options: { includeDeleted?: boolean } = {}): Project[] {
  const query = db.select().from(projects);
  const rows = (options.includeDeleted ? query : query.where(isNull(projects.deletedAt)))
    .orderBy(asc(projects.createdAt))
    .all()
    .map((row) => projectSchema.parse(row));
  const order = getProjectOrder(db);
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

export function reorderProjects(db: Db, projectIds: string[]): Project[] {
  const existing = listProjects(db).map((project) => project.id);
  const known = new Set(existing);
  const requested = [...new Set(projectIds)].filter((id) => known.has(id));
  const requestedSet = new Set(requested);
  const rest = existing.filter((id) => !requestedSet.has(id));
  setProjectOrder(db, [...requested, ...rest]);
  return listProjects(db);
}

export function getProject(db: Db, id: string): Project | null {
  const row = db
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
    .get();
  return row ? projectSchema.parse(row) : null;
}

export function getProjectBySlug(db: Db, slug: string): Project | null {
  const row = db
    .select()
    .from(projects)
    .where(and(eq(projects.slug, slug), isNull(projects.deletedAt)))
    .get();
  return row ? projectSchema.parse(row) : null;
}

export function updateProject(db: Db, id: string, patch: ProjectPatch): Project {
  db.update(projects).set(patch).where(eq(projects.id, id)).run();
  return getProject(db, id)!;
}

export function restoreProject(db: Db, projectId: string): Project {
  db.update(projects)
    .set({ status: 'active', archivedAt: null })
    .where(eq(projects.id, projectId))
    .run();
  return getProject(db, projectId)!;
}

export function setOrderMode(db: Db, projectId: string, orderMode: OrderMode): Project {
  db.update(projects).set({ orderMode }).where(eq(projects.id, projectId)).run();
  return getProject(db, projectId)!;
}

export function archiveProject(db: Db, projectId: string): Project {
  const at = new Date().toISOString();
  db.update(projects)
    .set({ status: 'archived', archivedAt: at })
    .where(eq(projects.id, projectId))
    .run();
  return getProject(db, projectId)!;
}

export function deleteProject(db: Db, projectId: string): Project | null {
  const project = getProject(db, projectId);
  if (!project) return null;

  const at = new Date().toISOString();
  const archivedAt = project.archivedAt ?? at;
  db.update(projects)
    .set({ status: 'archived', archivedAt, deletedAt: at })
    .where(eq(projects.id, projectId))
    .run();

  return projectSchema.parse({ ...project, status: 'archived', archivedAt, deletedAt: at });
}

function itemIdOf(input: EventInputData): string | null {
  switch (input.type) {
    case 'undo':
      return null;
    default:
      return input.payload.itemId;
  }
}

export function appendEvent(
  db: Db,
  input: EventInput,
  options: { isUndo?: boolean; undoneEventId?: string; createdAt?: string } = {},
): EventRecord {
  const parsed = eventInputSchema.parse(input);
  const prepared = prepareInput(db, parsed);

  const record = eventRecordSchema.parse({
    id: randomUUID(),
    projectId: prepared.projectId ?? null,
    itemId: itemIdOf(prepared),
    type: prepared.type,
    payload: prepared.payload,
    createdAt: options.createdAt ?? new Date().toISOString(),
    isUndo: options.isUndo ?? false,
    undoneEventId: options.undoneEventId ?? null,
  });

  db.transaction((tx) => {
    tx.insert(events).values({ ...record, payload: record.payload }).run();
    applyEvent(tx as Db, record);
    if (record.type === 'item.reorder' && record.projectId === null && !options.isUndo) {
      setInboxOrderMode(tx as Db, 'manual');
    }
  });

  return record;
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

export function undoLast(db: Db, projectId?: string | null): EventRecord | null {
  const condition: SQL | undefined =
    projectId === undefined
      ? undefined
      : projectId === null
        ? isNull(events.projectId)
        : eq(events.projectId, projectId);

  const rows = db
    .select()
    .from(events)
    .where(and(eq(events.isUndo, false), isNull(events.undoneEventId), condition))
    .orderBy(desc(events.createdAt), desc(sql`events.rowid`))
    .all();

  for (const row of rows) {
    const last = eventRecordSchema.parse(row);
    const inverse = inverseOf(last);
    if (!inverse) continue;

    const undoEvent = appendEvent(
      db,
      { ...inverse, projectId: last.projectId },
      { isUndo: true },
    );

    db.update(events).set({ undoneEventId: undoEvent.id }).where(eq(events.id, last.id)).run();
    return undoEvent;
  }

  return null;
}

export function redoLast(db: Db, projectId?: string | null): EventRecord | null {
  const condition: SQL | undefined =
    projectId === undefined
      ? undefined
      : projectId === null
        ? isNull(events.projectId)
        : eq(events.projectId, projectId);

  const latest = db
    .select()
    .from(events)
    .where(condition)
    .orderBy(desc(events.createdAt), desc(sql`events.rowid`))
    .get();

  if (!latest || !latest.isUndo || latest.undoneEventId) return null;

  const undoEvent = eventRecordSchema.parse(latest);
  const originalRow = db
    .select()
    .from(events)
    .where(eq(events.undoneEventId, undoEvent.id))
    .orderBy(desc(events.createdAt), desc(sql`events.rowid`))
    .get();
  if (!originalRow) return null;

  const original = eventRecordSchema.parse(originalRow);
  const redoEvent = appendEvent(db, {
    type: original.type,
    projectId: original.projectId,
    payload: original.payload,
  } as unknown as EventInput);

  db.update(events).set({ undoneEventId: redoEvent.id }).where(eq(events.id, undoEvent.id)).run();
  return redoEvent;
}

export interface ListItemsOptions {
  projectId?: string | null;
  includeDeleted?: boolean;
  orderMode?: OrderMode;
}

export function listItems(db: Db, options: ListItemsOptions = {}): Item[] {
  const conditions: SQL[] = [
    ...(options.projectId === null
      ? [isNull(items.projectId)]
      : options.projectId
        ? [eq(items.projectId, options.projectId)]
        : []),
    ...(options.includeDeleted ? [] : [isNull(items.deletedAt)]),
  ];
  const orderMode =
    options.orderMode ?? (options.projectId === null ? getInboxOrderMode(db) : undefined);

  const rows = db
    .select()
    .from(items)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(orderMode === 'manual' ? asc(items.rank) : desc(items.createdAt))
    .all()
    .map((row) => itemSchema.parse(row));

  if (options.includeDeleted) return rows;

  const liveParentIds = new Set(
    rows.filter((row) => row.parentId === null).map((row) => row.id),
  );
  return rows.filter(
    (row) => row.parentId === null || liveParentIds.has(row.parentId),
  );
}

export function getItem(db: Db, id: string): Item | null {
  const row = db.select().from(items).where(eq(items.id, id)).get();
  return row ? itemSchema.parse(row) : null;
}

export function searchItems(db: Db, query: string, projectId?: string | null): Item[] {
  const pattern = `%${query}%`;
  const scope: SQL | undefined =
    projectId === undefined
      ? undefined
      : projectId === null
        ? isNull(items.projectId)
        : eq(items.projectId, projectId);

  const direct = db
    .select()
    .from(items)
    .where(
      and(
        scope,
        isNull(items.deletedAt),
        isNull(items.parentId),
        or(like(items.title, pattern), like(items.body, pattern), like(items.url, pattern)),
      ),
    )
    .all();

  const eventScope: SQL | undefined =
    projectId === undefined
      ? undefined
      : projectId === null
        ? isNull(events.projectId)
        : eq(events.projectId, projectId);

  const referencedIds = db
    .select({ itemId: events.itemId })
    .from(events)
    .where(and(eventScope, sql`events.payload LIKE ${pattern}`))
    .all()
    .map((row) => row.itemId)
    .filter((id): id is string => id !== null);

  const referenced = referencedIds.length
    ? db
        .select()
        .from(items)
        .where(
          and(
            isNull(items.deletedAt),
            isNull(items.parentId),
            or(...referencedIds.map((id) => eq(items.id, id))),
          ),
        )
        .all()
    : [];

  const byId = new Map([...direct, ...referenced].map((row) => [row.id, row]));
  const matchedParents = [...byId.values()];
  if (!matchedParents.length) return [];

  const children = db
    .select()
    .from(items)
    .where(
      and(
        isNull(items.deletedAt),
        inArray(
          items.parentId,
          matchedParents.map((row) => row.id),
        ),
      ),
    )
    .all();

  for (const child of children) byId.set(child.id, child);

  return [...byId.values()]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((row) => itemSchema.parse(row));
}

export interface DoneEntry {
  itemId: string;
  title: string;
  completedAt: string;
}

export function getDoneEntries(db: Db, from: string, to: string): DoneEntry[] {
  const entries = db
    .select()
    .from(events)
    .where(
      and(
        gte(events.createdAt, from),
        lte(events.createdAt, to),
        eq(events.isUndo, false),
        isNull(events.undoneEventId),
      ),
    )
    .all()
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

  const topLevelIds = new Set(
    db
      .select({ id: items.id })
      .from(items)
      .where(
        and(
          inArray(
            items.id,
            [...new Set(entries.map((entry) => entry.itemId))],
          ),
          isNull(items.parentId),
        ),
      )
      .all()
      .map((row) => row.id),
  );

  return entries.filter((entry) => topLevelIds.has(entry.itemId));
}

export function purgeExpiredChildren(
  db: Db,
  now = new Date(),
  retentionDays = 14,
): number {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000).toISOString();
  const parentIds = db
    .select({ id: items.id })
    .from(items)
    .where(
      and(
        isNull(items.parentId),
        isNotNull(items.deletedAt),
        lt(items.deletedAt, cutoff),
      ),
    )
    .all()
    .map((row) => row.id);

  if (!parentIds.length) return 0;

  const children = db
    .select()
    .from(items)
    .where(inArray(items.parentId, parentIds))
    .all();

  for (const child of children) {
    appendEvent(db, {
      type: 'item.purge',
      projectId: child.projectId,
      payload: { itemId: child.id },
    });
  }

  return children.length;
}

export function getStaleItems(db: Db, days: number, now: string): Item[] {
  const cutoff = new Date(new Date(now).getTime() - days * 86_400_000).toISOString();
  return db
    .select()
    .from(items)
    .where(
      and(
        isNull(items.deletedAt),
        isNull(items.parentId),
        ne(items.status, 'done'),
        lt(items.updatedAt, cutoff),
      ),
    )
    .orderBy(asc(items.updatedAt))
    .all()
    .map((row) => itemSchema.parse(row));
}

export function getExportData(
  db: Db,
): Omit<Snapshot, 'version' | 'exportedAt'> {
  return {
    projects: db
      .select()
      .from(projects)
      .orderBy(asc(projects.createdAt))
      .all()
      .map((row) => projectSchema.parse(row)),
    items: db
      .select()
      .from(items)
      .orderBy(asc(items.rank))
      .all()
      .map((row) => itemSchema.parse(row)),
    events: db
      .select()
      .from(events)
      .orderBy(asc(events.createdAt), asc(sql`events.rowid`))
      .all()
      .map((row) => eventRecordSchema.parse(row)),
    settings: db
      .select()
      .from(settings)
      .orderBy(asc(settings.key))
      .all()
      .map((row) => ({ key: row.key, value: row.value })),
  };
}

export function importSnapshot(db: Db, input: unknown): Snapshot {
  const snapshot = snapshotSchema.parse(input);

  db.transaction((tx) => {
    tx.delete(items).run();
    tx.delete(events).run();
    tx.delete(settings).run();
    tx.delete(projects).run();

    if (snapshot.projects.length) tx.insert(projects).values(snapshot.projects).run();
    if (snapshot.events.length) tx.insert(events).values(snapshot.events).run();
    if (snapshot.settings.length) tx.insert(settings).values(snapshot.settings).run();

    rebuildProjection(tx as Db);
  });

  return snapshot;
}
