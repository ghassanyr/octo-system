import type { FastifyInstance } from 'fastify';
import {
  eventInputSchema,
  orderSettingSchema,
  projectInputSchema,
  projectOrderSchema,
  projectPatchSchema,
  tagColorInputSchema,
  type EventInput,
} from '@octo/shared';
import type { Db } from '../db/client.js';
import {
  getInboxOrderMode,
  getTagColors,
  setInboxOrderMode,
  setTagColor,
} from '../db/settings.js';
import {
  appendEvent,
  archiveProject,
  createProject,
  deleteProject,
  getDoneEntries,
  getItem,
  getProject,
  getStaleItems,
  listItems,
  listProjects,
  redoLast,
  reorderProjects,
  restoreProject,
  searchItems,
  undoLast,
  updateProject,
} from '../db/repository.js';

interface ApiRouteOptions {
  db: Db;
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'project'
  );
}

function uniqueSlug(db: Db, name: string): string {
  const base = slugify(name);
  let slug = base;
  let suffix = 2;
  while (listProjects(db, { includeDeleted: true }).some((project) => project.slug === slug)) {
    slug = `${base}-${suffix++}`;
  }
  return slug;
}

export async function apiRoutes(app: FastifyInstance, options: ApiRouteOptions) {
  const { db } = options;

  app.get('/api/projects', async () => listProjects(db));

  app.post('/api/projects', async (request, reply) => {
    const parsed = projectInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid project name' });
    return createProject(db, {
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      slug: uniqueSlug(db, parsed.data.name),
    });
  });

  app.patch('/api/projects/order', async (request, reply) => {
    const parsed = projectOrderSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid project order' });
    return reorderProjects(db, parsed.data.projectIds);
  });

  app.patch('/api/projects/:id', async (request, reply) => {
    const params = request.params as { id: string };
    if (!getProject(db, params.id)) return reply.code(404).send({ error: 'Project not found' });
    const parsed = projectPatchSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid project details' });
    return updateProject(db, params.id, parsed.data);
  });

  app.post('/api/projects/:id/archive', async (request, reply) => {
    const params = request.params as { id: string };
    if (!getProject(db, params.id)) return reply.code(404).send({ error: 'Project not found' });
    return archiveProject(db, params.id);
  });

  app.post('/api/projects/:id/restore', async (request, reply) => {
    const params = request.params as { id: string };
    if (!getProject(db, params.id)) return reply.code(404).send({ error: 'Project not found' });
    return restoreProject(db, params.id);
  });

  app.delete('/api/projects/:id', async (request, reply) => {
    const params = request.params as { id: string };
    const deleted = deleteProject(db, params.id);
    if (!deleted) return reply.code(404).send({ error: 'Project not found' });
    return deleted;
  });

  app.get('/api/tags/colors', async () => getTagColors(db));

  app.patch('/api/tags/colors', async (request, reply) => {
    const parsed = tagColorInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid tag color' });
    return setTagColor(db, parsed.data.tag, parsed.data.color);
  });

  app.get('/api/inbox/order', async () => ({ orderMode: getInboxOrderMode(db) }));

  app.patch('/api/inbox/order', async (request, reply) => {
    const parsed = orderSettingSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid order mode' });
    setInboxOrderMode(db, parsed.data.orderMode);
    return { orderMode: parsed.data.orderMode };
  });

  app.get('/api/inbox', async () => listItems(db, { projectId: null }));

  app.get('/api/projects/:id/items', async (request, reply) => {
    const params = request.params as { id: string };
    const project = getProject(db, params.id);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    return listItems(db, { projectId: project.id, orderMode: project.orderMode });
  });

  app.get('/api/search', async (request, reply) => {
    const query = request.query as { q?: string; projectId?: string };
    if (!query.q?.trim()) return [];

    const projectId = query.projectId?.trim() || undefined;
    if (projectId && !getProject(db, projectId)) {
      return reply.code(404).send({ error: 'Project not found' });
    }

    return searchItems(db, query.q.trim(), projectId);
  });

  app.post('/api/events', async (request, reply) => {
    const parsed = eventInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid event', details: parsed.error.issues });
    }

    if (parsed.data.type === 'item.purge') {
      return reply.code(400).send({ error: 'Purges are managed automatically' });
    }

    if (parsed.data.type === 'item.add' && parsed.data.payload.parentId) {
      const parent = getItem(db, parsed.data.payload.parentId);
      if (!parent || parent.deletedAt) {
        return reply.code(400).send({ error: 'Parent entry not found' });
      }
      if (parent.parentId !== null) {
        return reply.code(400).send({ error: 'Sub-items cannot be nested' });
      }
      if (parsed.data.payload.kind !== 'task') {
        return reply.code(400).send({ error: 'Sub-items must be tasks' });
      }
    }

    if (parsed.data.type === 'item.move') {
      const item = getItem(db, parsed.data.payload.itemId);
      if (item?.parentId) {
        return reply.code(400).send({ error: 'Sub-items move with their parent' });
      }
    }

    return appendEvent(db, parsed.data as EventInput);
  });

  app.post('/api/undo', async (request) => {
    const body = (request.body ?? {}) as { projectId?: string | null };
    return undoLast(db, body.projectId);
  });

  app.post('/api/redo', async (request) => {
    const body = (request.body ?? {}) as { projectId?: string | null };
    return redoLast(db, body.projectId);
  });

  app.get('/api/review/digest', async (request) => {
    const query = request.query as { from?: string; to?: string };
    const to = query.to ?? new Date().toISOString();
    const from = query.from ?? new Date(Date.now() - 7 * 86_400_000).toISOString();
    return getDoneEntries(db, from, to);
  });

  app.get('/api/review/stale', async (request) => {
    const query = request.query as { days?: string };
    const days = Number(query.days ?? 14);
    return getStaleItems(db, Number.isFinite(days) ? days : 14, new Date().toISOString());
  });
}
