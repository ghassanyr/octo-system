import type { EventInput, ItemKind, ItemStatus } from '@octo/shared';
import type { Db } from './db/client.js';
import { appendEvent, createProject, getItem, listProjects } from './db/repository.js';

interface SeedOperation {
  at: string;
  input: EventInput;
}

export interface SeedSummary {
  projectsCreated: number;
  itemsSeeded: number;
}

const demoProjects = [
  {
    id: 'demo-project-atlas',
    name: 'Atlas',
    slug: 'demo-atlas',
    description: 'Launch work and the loose ends around it.',
  },
  {
    id: 'demo-project-beacon',
    name: 'Beacon',
    slug: 'demo-beacon',
    description: 'Research, writing, and references.',
  },
] as const;

const atlas = demoProjects[0].id;
const beacon = demoProjects[1].id;

function startOfWeekUtc(now: Date): Date {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - mondayOffset);
  return date;
}

function daysAgo(now: Date, days: number, hour = 9): string {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
}

function inWeek(now: Date, weekOffset: number, day: number, hour: number): string {
  const date = startOfWeekUtc(now);
  date.setUTCDate(date.getUTCDate() + weekOffset * 7 + day);
  date.setUTCHours(hour, 0, 0, 0);
  return new Date(Math.min(date.getTime(), now.getTime())).toISOString();
}

function itemIdOf(input: EventInput): string {
  return 'itemId' in input.payload ? input.payload.itemId : '';
}

export function seedDemo(db: Db, now = new Date()): SeedSummary {
  let projectsCreated = 0;
  const existingProjects = listProjects(db, { includeDeleted: true });

  for (const project of demoProjects) {
    if (existingProjects.some((entry) => entry.slug === project.slug)) continue;
    createProject(db, { ...project, createdAt: daysAgo(now, 30) });
    projectsCreated += 1;
  }

  const operations: SeedOperation[] = [];

  const add = (
    itemId: string,
    projectId: string | null,
    kind: ItemKind,
    title: string,
    at: string,
    extra: { body?: string; url?: string; tags?: string[] } = {},
  ) => {
    operations.push({
      at,
      input: {
        type: 'item.add',
        projectId,
        payload: {
          itemId,
          kind,
          title,
          body: extra.body ?? null,
          url: extra.url ?? null,
          tags: extra.tags ?? [],
        },
      },
    });
  };

  const setStatus = (
    itemId: string,
    projectId: string | null,
    title: string,
    status: ItemStatus,
    at: string,
  ) => {
    operations.push({
      at,
      input: { type: 'item.status', projectId, payload: { itemId, status, title } },
    });
  };

  const snooze = (itemId: string, projectId: string | null, at: string) => {
    operations.push({
      at,
      input: { type: 'item.snooze', projectId, payload: { itemId, at } },
    });
  };

  add(
    'demo-atlas-hosting',
    atlas,
    'task',
    'Set up hosting',
    inWeek(now, -1, 1, 9),
    { tags: ['ops'] },
  );
  setStatus('demo-atlas-hosting', atlas, 'Set up hosting', 'done', inWeek(now, -1, 2, 15));

  add('demo-atlas-retro', atlas, 'task', 'Schedule retro', daysAgo(now, 21), {
    tags: ['team'],
  });
  snooze('demo-atlas-retro', atlas, daysAgo(now, 2));

  add('demo-atlas-invoice', atlas, 'task', 'Chase invoice', daysAgo(now, 20), {
    tags: ['admin'],
  });
  setStatus('demo-atlas-invoice', atlas, 'Chase invoice', 'doing', daysAgo(now, 19));

  add('demo-beacon-copy', beacon, 'task', 'Refresh onboarding copy', daysAgo(now, 18), {
    tags: ['writing'],
  });
  add('demo-inbox-analytics', null, 'task', 'Compare analytics tools', daysAgo(now, 16), {
    tags: ['research'],
  });
  setStatus(
    'demo-inbox-analytics',
    null,
    'Compare analytics tools',
    'blocked',
    daysAgo(now, 15),
  );

  add(
    'demo-beacon-sqlite-link',
    beacon,
    'link',
    'SQLite documentation',
    daysAgo(now, 6),
    { url: 'https://www.sqlite.org/docs.html', tags: ['reference'] },
  );
  add('demo-atlas-outline', atlas, 'task', 'Draft launch outline', inWeek(now, 0, 0, 9), {
    tags: ['launch'],
  });
  setStatus('demo-atlas-outline', atlas, 'Draft launch outline', 'done', inWeek(now, 0, 1, 11));

  add(
    'demo-atlas-log-note',
    atlas,
    'note',
    'Decision: keep the log append-only',
    daysAgo(now, 2),
    {
      body: 'Rebuildable projections stay derived; history is never rewritten.',
      tags: ['decision'],
    },
  );
  add('demo-beacon-notes', beacon, 'task', 'Send review notes', inWeek(now, 0, 2, 14), {
    tags: ['review'],
  });
  setStatus('demo-beacon-notes', beacon, 'Send review notes', 'done', inWeek(now, 0, 3, 16));
  add('demo-beacon-quotes', beacon, 'task', 'Collect customer quotes', daysAgo(now, 1), {
    tags: ['research'],
  });
  setStatus('demo-beacon-quotes', beacon, 'Collect customer quotes', 'doing', daysAgo(now, 1, 12));

  const itemIds = new Set(operations.map((operation) => itemIdOf(operation.input)));
  const existing = new Set([...itemIds].filter((itemId) => getItem(db, itemId)));

  const pending = operations
    .filter((operation) => !existing.has(itemIdOf(operation.input)))
    .sort((a, b) => a.at.localeCompare(b.at));

  for (const operation of pending) {
    appendEvent(db, operation.input, { createdAt: operation.at });
  }

  return {
    projectsCreated,
    itemsSeeded: new Set(pending.map((operation) => itemIdOf(operation.input))).size,
  };
}
