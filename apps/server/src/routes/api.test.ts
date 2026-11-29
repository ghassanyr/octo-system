import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';

describe('project and capture API', () => {
  it('creates projects and captures all three entry kinds through events', async () => {
    const app = await buildApp({ dbPath: ':memory:' });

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
});
