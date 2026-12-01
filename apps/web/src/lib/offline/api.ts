import {
  eventInputSchema,
  orderSettingSchema,
  projectInputSchema,
  projectOrderSchema,
  projectPatchSchema,
  tagColorInputSchema,
  type EventInput,
  type EventRecord,
  type Item,
  type OrderMode,
  type OrderSetting,
  type Project,
  type TagColor,
  type TagColors,
} from '@octo/shared';
import { offlineDb } from './db';
import {
  appendEvent,
  archiveProject,
  createProject,
  deleteProject,
  getDoneEntries,
  getItem,
  getProject,
  getStaleItems,
  importSnapshot,
  listItems,
  listProjects,
  redoLast,
  reorderProjects,
  restoreProject,
  searchItems,
  undoLast,
  updateProject,
} from './repository';
import { getInboxOrderMode, getTagColors, setInboxOrderMode, setTagColor as setLocalTagColor } from './settings';
import { buildSnapshot, snapshotToJson } from './snapshot';
import type { DigestEntry, DigestRange } from '../remote-api';

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'project'
  );
}

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  let slug = base;
  let suffix = 2;
  const existing = new Set((await listProjects(offlineDb, { includeDeleted: true })).map((p) => p.slug));
  while (existing.has(slug)) {
    slug = `${base}-${suffix++}`;
  }
  return slug;
}

export const localApi = {
  projects: async (): Promise<Project[]> => listProjects(offlineDb),

  tagColors: async (): Promise<TagColors> => getTagColors(offlineDb),

  setTagColor: async (tag: string, color: TagColor | null): Promise<TagColors> => {
    const parsed = tagColorInputSchema.safeParse({ tag, color });
    if (!parsed.success) throw new Error('Invalid tag color');
    return setLocalTagColor(offlineDb, parsed.data.tag, parsed.data.color);
  },

  createProject: async (name: string): Promise<Project> => {
    const parsed = projectInputSchema.safeParse({ name });
    if (!parsed.success) throw new Error('Invalid project name');
    const slug = await uniqueSlug(parsed.data.name);
    return createProject(offlineDb, {
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      slug,
    });
  },

  renameProject: async (id: string, name: string): Promise<Project> => {
    const current = await getProject(offlineDb, id);
    if (!current) throw new Error('Project not found');
    const parsed = projectPatchSchema.safeParse({ name });
    if (!parsed.success) throw new Error('Invalid project details');
    return updateProject(offlineDb, id, parsed.data);
  },

  setOrderMode: async (id: string, orderMode: OrderMode): Promise<Project> => {
    const current = await getProject(offlineDb, id);
    if (!current) throw new Error('Project not found');
    const parsed = projectPatchSchema.safeParse({ orderMode });
    if (!parsed.success) throw new Error('Invalid project details');
    return updateProject(offlineDb, id, parsed.data);
  },

  reorderProjects: async (projectIds: string[]): Promise<Project[]> => {
    const parsed = projectOrderSchema.safeParse({ projectIds });
    if (!parsed.success) throw new Error('Invalid project order');
    return reorderProjects(offlineDb, parsed.data.projectIds);
  },

  archiveProject: async (id: string): Promise<Project> => {
    const current = await getProject(offlineDb, id);
    if (!current) throw new Error('Project not found');
    return archiveProject(offlineDb, id);
  },

  restoreProject: async (id: string): Promise<Project> => {
    const current = await getProject(offlineDb, id);
    if (!current) throw new Error('Project not found');
    return restoreProject(offlineDb, id);
  },

  deleteProject: async (id: string): Promise<Project> => {
    const deleted = await deleteProject(offlineDb, id);
    if (!deleted) throw new Error('Project not found');
    return deleted;
  },

  inbox: async (): Promise<Item[]> => listItems(offlineDb, { projectId: null }),

  inboxOrder: async (): Promise<OrderSetting> => ({
    orderMode: await getInboxOrderMode(offlineDb),
  }),

  setInboxOrder: async (orderMode: OrderMode): Promise<OrderSetting> => {
    const parsed = orderSettingSchema.safeParse({ orderMode });
    if (!parsed.success) throw new Error('Invalid order mode');
    await setInboxOrderMode(offlineDb, parsed.data.orderMode);
    return { orderMode: parsed.data.orderMode };
  },

  projectItems: async (projectId: string): Promise<Item[]> => {
    const project = await getProject(offlineDb, projectId);
    if (!project) throw new Error('Project not found');
    return listItems(offlineDb, { projectId: project.id, orderMode: project.orderMode });
  },

  search: async (query: string, projectId?: string | null): Promise<Item[]> => {
    if (!query.trim()) return [];
    if (projectId) {
      const project = await getProject(offlineDb, projectId);
      if (!project) throw new Error('Project not found');
    }
    return searchItems(offlineDb, query.trim(), projectId);
  },

  appendEvent: async (input: EventInput): Promise<EventRecord> => {
    const parsed = eventInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error('Invalid event');
    }

    if (parsed.data.type === 'item.purge') {
      throw new Error('Purges are managed automatically');
    }

    if (parsed.data.type === 'item.add' && parsed.data.payload.parentId) {
      const parent = await getItem(offlineDb, parsed.data.payload.parentId);
      if (!parent || parent.deletedAt) {
        throw new Error('Parent entry not found');
      }
      if (parent.parentId !== null) {
        throw new Error('Sub-items cannot be nested');
      }
      if (parsed.data.payload.kind !== 'task') {
        throw new Error('Sub-items must be tasks');
      }
    }

    if (parsed.data.type === 'item.move') {
      const item = await getItem(offlineDb, parsed.data.payload.itemId);
      if (item?.parentId) {
        throw new Error('Sub-items move with their parent');
      }
    }

    return appendEvent(offlineDb, parsed.data as EventInput);
  },

  undo: async (projectId?: string | null): Promise<EventRecord | null> => {
    return undoLast(offlineDb, projectId);
  },

  redo: async (projectId?: string | null): Promise<EventRecord | null> => {
    return redoLast(offlineDb, projectId);
  },

  digest: async (range?: DigestRange): Promise<DigestEntry[]> => {
    const to = range?.to ?? new Date().toISOString();
    const from = range?.from ?? new Date(Date.now() - 7 * 86_400_000).toISOString();
    return getDoneEntries(offlineDb, from, to);
  },

  stale: async (days = 14): Promise<Item[]> => {
    const safeDays = Number.isFinite(days) ? days : 14;
    return getStaleItems(offlineDb, safeDays, new Date().toISOString());
  },

  exportSnapshotJson: async (): Promise<string> => {
    const snapshot = await buildSnapshot(offlineDb);
    return snapshotToJson(snapshot);
  },

  importSnapshot: async (json: string): Promise<void> => {
    await importSnapshot(offlineDb, JSON.parse(json));
  },
};
