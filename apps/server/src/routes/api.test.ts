import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';

describe('project and capture API', () => {
  it('creates projects and captures all three entry kinds through events', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { name: 'Web App' },
      });
      expect(created.statusCode).toBe(200);
      const project = created.json<{ id: string; slug: string }>();
      expect(project.slug).toBe('web-app');

      const itemIds = [randomUUID(), randomUUID(), randomUUID()];
      const kinds = ['task', 'note', 'link'] as const;

      for (const [index, kind] of kinds.entries()) {
        const response = await app.inject({
          method: 'POST',
          url: '/api/events',
          payload: {
            type: 'item.add',
            projectId: project.id,
            payload: {
              itemId: itemIds[index],
              kind,
              title: `${kind} entry`,
              tags: ['test'],
              body: kind === 'note' ? 'Some context' : null,
              url: kind === 'link' ? 'https://example.com' : null,
            },
          },
        });
        expect(response.statusCode).toBe(200);
      }

      const items = await app.inject({ method: 'GET', url: `/api/projects/${project.id}/items` });
      expect(items.json<{ kind: string }[]>().map((item) => item.kind).sort()).toEqual([
        'link',
        'note',
        'task',
      ]);

      const moved = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.move',
          projectId: project.id,
          payload: { itemId: itemIds[0], projectId: null },
        },
      });
      expect(moved.statusCode).toBe(200);

      const inbox = await app.inject({ method: 'GET', url: '/api/inbox' });
      expect(inbox.json<{ id: string }[]>()).toMatchObject([{ id: itemIds[0] }]);
    } finally {
      await app.close();
    }
  });

  it('persists order mode and undoes a status change', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { name: 'Order Test' },
      });
      const project = created.json<{ id: string }>();

      const itemIds = ['A', 'B'].map((title) => {
        const itemId = randomUUID();
        return { itemId, title };
      });

      for (const { itemId, title } of itemIds) {
        const response = await app.inject({
          method: 'POST',
          url: '/api/events',
          payload: {
            type: 'item.add',
            projectId: project.id,
            payload: { itemId, kind: 'task', title },
          },
        });
        expect(response.statusCode).toBe(200);
      }

      const patched = await app.inject({
        method: 'PATCH',
        url: `/api/projects/${project.id}`,
        payload: { orderMode: 'manual' },
      });
      expect(patched.json<{ orderMode: string }>().orderMode).toBe('manual');

      const [a, b] = itemIds;
      const reordered = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.reorder',
          projectId: project.id,
          payload: { itemId: a!.itemId, beforeId: b!.itemId, afterId: null },
        },
      });
      expect(reordered.statusCode).toBe(200);

      const manual = await app.inject({
        method: 'GET',
        url: `/api/projects/${project.id}/items`,
      });
      expect(manual.json<{ title: string }[]>().map((item) => item.title)).toEqual(['B', 'A']);

      const done = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.status',
          projectId: project.id,
          payload: { itemId: b!.itemId, status: 'done', title: 'B' },
        },
      });
      expect(done.statusCode).toBe(200);

      const undone = await app.inject({
        method: 'POST',
        url: '/api/undo',
        payload: { projectId: project.id },
      });
      expect(undone.statusCode).toBe(200);

      const itemsAfter = await app.inject({
        method: 'GET',
        url: `/api/projects/${project.id}/items`,
      });
      expect(
        itemsAfter.json<{ id: string; status: string }[]>().find((item) => item.id === b!.itemId),
      ).toMatchObject({ status: 'open' });
    } finally {
      await app.close();
    }
  });

  it('scopes search to one project when asked', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const projects: { id: string }[] = [];
      for (const name of ['Atlas', 'Beacon']) {
        const response = await app.inject({
          method: 'POST',
          url: '/api/projects',
          payload: { name },
        });
        projects.push(response.json<{ id: string }>());
      }

      for (const [index, project] of projects.entries()) {
        await app.inject({
          method: 'POST',
          url: '/api/events',
          payload: {
            type: 'item.add',
            projectId: project.id,
            payload: {
              itemId: randomUUID(),
              kind: 'task',
              title: index === 0 ? 'Launch checklist' : 'Launch review',
              tags: ['launch'],
            },
          },
        });
      }

      const scoped = await app.inject({
        method: 'GET',
        url: `/api/search?q=launch&projectId=${projects[0]!.id}`,
      });
      expect(scoped.json<{ title: string }[]>()).toMatchObject([{ title: 'Launch checklist' }]);

      const global = await app.inject({ method: 'GET', url: '/api/search?q=launch' });
      expect(global.json<{ title: string }[]>()).toHaveLength(2);

      const missing = await app.inject({
        method: 'GET',
        url: '/api/search?q=launch&projectId=unknown',
      });
      expect(missing.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('renames an entry and undo restores the old title', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { name: 'Naming' },
      });
      const project = created.json<{ id: string }>();
      const itemId = randomUUID();

      await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.add',
          projectId: project.id,
          payload: { itemId, kind: 'task', title: 'Before' },
        },
      });

      const renamed = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.edit',
          projectId: project.id,
          payload: { itemId, title: 'After' },
        },
      });
      expect(renamed.statusCode).toBe(200);

      const after = await app.inject({ method: 'GET', url: `/api/projects/${project.id}/items` });
      expect(after.json<{ title: string }[]>()[0]?.title).toBe('After');

      await app.inject({ method: 'POST', url: '/api/undo', payload: { projectId: project.id } });

      const before = await app.inject({ method: 'GET', url: `/api/projects/${project.id}/items` });
      expect(before.json<{ title: string }[]>()[0]?.title).toBe('Before');
    } finally {
      await app.close();
    }
  });

  it('deletes a project without leaving it in lists or blocking its name', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { name: 'Temporary' },
      });
      const project = created.json<{ id: string; slug: string }>();

      const deleted = await app.inject({
        method: 'DELETE',
        url: `/api/projects/${project.id}`,
      });
      expect(deleted.statusCode).toBe(200);
      expect(deleted.json<{ deletedAt: string | null }>().deletedAt).toBeTruthy();

      const listed = await app.inject({ method: 'GET', url: '/api/projects' });
      expect(listed.json<{ id: string }[]>()).toEqual([]);

      const missing = await app.inject({
        method: 'GET',
        url: `/api/projects/${project.id}/items`,
      });
      expect(missing.statusCode).toBe(404);

      const again = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { name: 'Temporary' },
      });
      expect(again.statusCode).toBe(200);
      expect(again.json<{ slug: string }>().slug).toBe('temporary-2');

      const missingDelete = await app.inject({
        method: 'DELETE',
        url: `/api/projects/${project.id}`,
      });
      expect(missingDelete.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('reorders the project sidebar and keeps new projects at the end', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      for (const name of ['Atlas', 'Beacon', 'Cinder']) {
        const response = await app.inject({
          method: 'POST',
          url: '/api/projects',
          payload: { name },
        });
        expect(response.statusCode).toBe(200);
      }

      const before = await app.inject({ method: 'GET', url: '/api/projects' });
      const ids = before.json<{ id: string }[]>().map((project) => project.id);
      expect(ids).toHaveLength(3);

      const reversed = [...ids].reverse();
      const reordered = await app.inject({
        method: 'PATCH',
        url: '/api/projects/order',
        payload: { projectIds: reversed },
      });
      expect(reordered.statusCode).toBe(200);
      expect(reordered.json<{ id: string }[]>().map((project) => project.id)).toEqual(reversed);

      const listed = await app.inject({ method: 'GET', url: '/api/projects' });
      expect(listed.json<{ id: string }[]>().map((project) => project.id)).toEqual(reversed);

      const created = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { name: 'Delta' },
      });
      const delta = created.json<{ id: string }>();
      const after = await app.inject({ method: 'GET', url: '/api/projects' });
      expect(after.json<{ id: string }[]>().map((project) => project.id)).toEqual([
        ...reversed,
        delta.id,
      ]);

      const invalid = await app.inject({
        method: 'PATCH',
        url: '/api/projects/order',
        payload: { projectIds: 'not-an-array' },
      });
      expect(invalid.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('reorders inbox entries and can reset to newest first', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const initialOrder = await app.inject({ method: 'GET', url: '/api/inbox/order' });
      expect(initialOrder.json<{ orderMode: string }>()).toEqual({ orderMode: 'chronological' });

      const ids = ['A', 'B', 'C'].map(() => randomUUID());
      for (const [index, itemId] of ids.entries()) {
        const response = await app.inject({
          method: 'POST',
          url: '/api/events',
          payload: {
            type: 'item.add',
            projectId: null,
            payload: { itemId, kind: 'task', title: `Inbox ${index + 1}` },
          },
        });
        expect(response.statusCode).toBe(200);
      }

      const before = await app.inject({ method: 'GET', url: '/api/inbox' });
      const original = before.json<{ id: string }[]>().map((item) => item.id);
      expect(original).toHaveLength(3);

      const reordered = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.reorder',
          projectId: null,
          payload: {
            itemId: original[0]!,
            beforeId: original[2]!,
            afterId: null,
          },
        },
      });
      expect(reordered.statusCode).toBe(200);

      const order = await app.inject({ method: 'GET', url: '/api/inbox/order' });
      expect(order.json<{ orderMode: string }>()).toEqual({ orderMode: 'manual' });

      const manual = await app.inject({ method: 'GET', url: '/api/inbox' });
      expect(manual.json<{ id: string }[]>().map((item) => item.id)).toEqual([
        original[1],
        original[2],
        original[0],
      ]);

      await app.inject({ method: 'POST', url: '/api/undo', payload: { projectId: null } });
      const undone = await app.inject({ method: 'GET', url: '/api/inbox' });
      expect(undone.json<{ id: string }[]>().map((item) => item.id)).toEqual(original);

      const reset = await app.inject({
        method: 'PATCH',
        url: '/api/inbox/order',
        payload: { orderMode: 'chronological' },
      });
      expect(reset.json<{ orderMode: string }>()).toEqual({ orderMode: 'chronological' });

      const chronological = await app.inject({ method: 'GET', url: '/api/inbox' });
      expect(chronological.json<{ id: string }[]>().map((item) => item.id)).toEqual(original);
    } finally {
      await app.close();
    }
  });

  it('creates one level of task sub-items and keeps them with their parent', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { name: 'Nested' },
      });
      const project = created.json<{ id: string }>();
      const parentId = randomUUID();
      const childId = randomUUID();

      await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.add',
          projectId: project.id,
          payload: { itemId: parentId, kind: 'task', title: 'Parent' },
        },
      });

      const child = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.add',
          projectId: null,
          payload: { itemId: childId, kind: 'task', title: 'Child', parentId },
        },
      });
      expect(child.statusCode).toBe(200);

      const items = await app.inject({
        method: 'GET',
        url: `/api/projects/${project.id}/items`,
      });
      expect(
        items.json<{ id: string; parentId: string | null; projectId: string | null }[]>().find(
          (item) => item.id === childId,
        ),
      ).toMatchObject({ parentId, projectId: project.id });

      const nested = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.add',
          projectId: project.id,
          payload: {
            itemId: randomUUID(),
            kind: 'task',
            title: 'Nested too deep',
            parentId: childId,
          },
        },
      });
      expect(nested.statusCode).toBe(400);

      const noteChild = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.add',
          projectId: project.id,
          payload: {
            itemId: randomUUID(),
            kind: 'note',
            title: 'Not a task',
            parentId,
          },
        },
      });
      expect(noteChild.statusCode).toBe(400);

      const movedChild = await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.move',
          projectId: project.id,
          payload: { itemId: childId, projectId: null },
        },
      });
      expect(movedChild.statusCode).toBe(400);

      await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.move',
          projectId: project.id,
          payload: { itemId: parentId, projectId: null },
        },
      });

      const inbox = await app.inject({ method: 'GET', url: '/api/inbox' });
      expect(inbox.json<{ id: string }[]>().map((item) => item.id).sort()).toEqual(
        [parentId, childId].sort(),
      );

      await app.inject({
        method: 'POST',
        url: '/api/events',
        payload: {
          type: 'item.delete',
          projectId: null,
          payload: { itemId: parentId },
        },
      });
      const hidden = await app.inject({ method: 'GET', url: '/api/inbox' });
      expect(hidden.json<{ id: string }[]>()).toEqual([]);

      await app.inject({ method: 'POST', url: '/api/undo', payload: { projectId: null } });
      const restored = await app.inject({ method: 'GET', url: '/api/inbox' });
      expect(restored.json<{ id: string }[]>().map((item) => item.id).sort()).toEqual(
        [parentId, childId].sort(),
      );
    } finally {
      await app.close();
    }
  });

  it('saves tag colors as settings and clears them', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const initial = await app.inject({ method: 'GET', url: '/api/tags/colors' });
      expect(initial.json()).toEqual({});

      const saved = await app.inject({
        method: 'PATCH',
        url: '/api/tags/colors',
        payload: { tag: 'work', color: 'teal' },
      });
      expect(saved.json()).toEqual({ work: 'teal' });

      const again = await app.inject({ method: 'GET', url: '/api/tags/colors' });
      expect(again.json()).toEqual({ work: 'teal' });

      const cleared = await app.inject({
        method: 'PATCH',
        url: '/api/tags/colors',
        payload: { tag: 'work', color: null },
      });
      expect(cleared.json()).toEqual({});

      const invalid = await app.inject({
        method: 'PATCH',
        url: '/api/tags/colors',
        payload: { tag: 'work', color: 'chartreuse' },
      });
      expect(invalid.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
