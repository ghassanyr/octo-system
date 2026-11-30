import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  sqliteTable,
  text,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';
import type { EventRecord } from '@octo/shared';

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  status: text('status', { enum: ['active', 'archived'] }).notNull().default('active'),
  orderMode: text('order_mode', { enum: ['chronological', 'manual'] })
    .notNull()
    .default('chronological'),
  createdAt: text('created_at').notNull(),
  archivedAt: text('archived_at'),
  deletedAt: text('deleted_at'),
});

export const items = sqliteTable(
  'items',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id').references(() => projects.id),
    parentId: text('parent_id').references((): AnySQLiteColumn => items.id),
    kind: text('kind', { enum: ['task', 'note', 'link'] }).notNull(),
    title: text('title').notNull(),
    body: text('body'),
    url: text('url'),
    status: text('status', { enum: ['open', 'doing', 'blocked', 'done'] })
      .notNull()
      .default('open'),
    tags: text('tags', { mode: 'json' })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    rank: text('rank').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    completedAt: text('completed_at'),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('items_project_idx').on(table.projectId),
    index('items_parent_idx').on(table.parentId),
    index('items_rank_idx').on(table.rank),
  ],
);

export const events = sqliteTable(
  'events',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id').references(() => projects.id),
    itemId: text('item_id'),
    type: text('type', {
      enum: [
        'item.add',
        'item.status',
        'item.reorder',
        'item.edit',
        'item.delete',
        'item.restore',
        'item.purge',
        'item.snooze',
        'item.move',
        'undo',
      ],
    }).notNull(),
    payload: text('payload', { mode: 'json' }).$type<EventRecord['payload']>().notNull(),
    createdAt: text('created_at').notNull(),
    isUndo: integer('is_undo', { mode: 'boolean' }).notNull().default(false),
    undoneEventId: text('undone_event_id'),
  },
  (table) => [
    index('events_project_idx').on(table.projectId),
    index('events_created_idx').on(table.createdAt),
  ],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
