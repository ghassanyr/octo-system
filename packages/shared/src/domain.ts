import { z } from 'zod';
import { itemKindSchema, itemStatusSchema } from './schemas.js';

export const idSchema = z.string().min(1);
export const isoDateSchema = z.iso.datetime();

export const projectStatusSchema = z.enum(['active', 'archived']);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const orderModeSchema = z.enum(['chronological', 'manual']);
export type OrderMode = z.infer<typeof orderModeSchema>;

export const tagColorSchema = z.enum(['plum', 'teal', 'amber', 'rose']);
export type TagColor = z.infer<typeof tagColorSchema>;

export const tagColorsSchema = z.record(z.string(), tagColorSchema);
export type TagColors = z.infer<typeof tagColorsSchema>;

export const tagColorInputSchema = z.object({
  tag: z.string().min(1),
  color: tagColorSchema.nullable(),
});
export type TagColorInput = z.infer<typeof tagColorInputSchema>;

export const orderSettingSchema = z.object({ orderMode: orderModeSchema });
export type OrderSetting = z.infer<typeof orderSettingSchema>;

export const projectOrderSchema = z.object({ projectIds: z.array(idSchema) });
export type ProjectOrder = z.infer<typeof projectOrderSchema>;

export const projectSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  slug: z.string().min(1),
  description: z.string().nullable(),
  status: projectStatusSchema,
  orderMode: orderModeSchema,
  createdAt: isoDateSchema,
  archivedAt: isoDateSchema.nullable(),
  deletedAt: isoDateSchema.nullable().default(null),
});
export type Project = z.infer<typeof projectSchema>;

export const itemSchema = z.object({
  id: idSchema,
  projectId: idSchema.nullable(),
  parentId: idSchema.nullable().default(null),
  kind: itemKindSchema,
  title: z.string(),
  body: z.string().nullable(),
  url: z.string().nullable(),
  status: itemStatusSchema,
  tags: z.array(z.string()),
  rank: z.string(),
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema,
  completedAt: isoDateSchema.nullable(),
  deletedAt: isoDateSchema.nullable(),
});
export type Item = z.infer<typeof itemSchema>;

export const settingSchema = z.object({
  key: z.string(),
  value: z.string(),
});
export type Setting = z.infer<typeof settingSchema>;

export const itemAddPayloadSchema = z.object({
  itemId: idSchema,
  parentId: idSchema.nullable().default(null),
  kind: itemKindSchema,
  title: z.string().min(1),
  body: z.string().nullable().default(null),
  url: z.string().nullable().default(null),
  tags: z.array(z.string()).default([]),
  rank: z.string().optional(),
});
export type ItemAddPayload = z.infer<typeof itemAddPayloadSchema>;

export const itemStatusPayloadSchema = z.object({
  itemId: idSchema,
  status: itemStatusSchema,
  title: z.string(),
  previousStatus: itemStatusSchema.optional(),
});
export type ItemStatusPayload = z.infer<typeof itemStatusPayloadSchema>;

export const itemReorderPayloadSchema = z.object({
  itemId: idSchema,
  rank: z.string().optional(),
  beforeId: idSchema.nullable().optional(),
  afterId: idSchema.nullable().optional(),
  previousRank: z.string().optional(),
  ranks: z.record(z.string(), z.string()).optional(),
  previousRanks: z.record(z.string(), z.string()).optional(),
});
export type ItemReorderPayload = z.infer<typeof itemReorderPayloadSchema>;

export const itemEditPayloadSchema = z.object({
  itemId: idSchema,
  title: z.string().optional(),
  body: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  previous: z
    .object({
      title: z.string(),
      body: z.string().nullable(),
      url: z.string().nullable(),
      tags: z.array(z.string()),
    })
    .optional(),
});
export type ItemEditPayload = z.infer<typeof itemEditPayloadSchema>;

export const itemDeletePayloadSchema = z.object({ itemId: idSchema });
export const itemRestorePayloadSchema = z.object({ itemId: idSchema });
export const itemPurgePayloadSchema = z.object({ itemId: idSchema });

export const itemSnoozePayloadSchema = z.object({
  itemId: idSchema,
  at: isoDateSchema.optional(),
  previousUpdatedAt: isoDateSchema.optional(),
});

export const itemMovePayloadSchema = z.object({
  itemId: idSchema,
  projectId: idSchema.nullable(),
  previousProjectId: idSchema.nullable().optional(),
  rank: z.string().optional(),
  previousRank: z.string().optional(),
});
export type ItemMovePayload = z.infer<typeof itemMovePayloadSchema>;

export const undoPayloadSchema = z.object({ undoneEventId: idSchema });

export const projectInputSchema = z.object({
  name: z.string().min(1),
  description: z.string().nullable().optional(),
});
export type ProjectInput = z.infer<typeof projectInputSchema>;

export const projectPatchSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  orderMode: orderModeSchema.optional(),
});
export type ProjectPatch = z.infer<typeof projectPatchSchema>;

const eventMeta = {
  id: idSchema,
  projectId: idSchema.nullable(),
  itemId: idSchema.nullable(),
  createdAt: isoDateSchema,
  isUndo: z.boolean(),
  undoneEventId: idSchema.nullable(),
};

export const eventRecordSchema = z.discriminatedUnion('type', [
  z.object({ ...eventMeta, type: z.literal('item.add'), payload: itemAddPayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('item.status'), payload: itemStatusPayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('item.reorder'), payload: itemReorderPayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('item.edit'), payload: itemEditPayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('item.delete'), payload: itemDeletePayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('item.restore'), payload: itemRestorePayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('item.purge'), payload: itemPurgePayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('item.snooze'), payload: itemSnoozePayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('item.move'), payload: itemMovePayloadSchema }),
  z.object({ ...eventMeta, type: z.literal('undo'), payload: undoPayloadSchema }),
]);
export type EventRecord = z.infer<typeof eventRecordSchema>;

const inputEvent = <T extends EventRecord['type'], P extends z.ZodType>(
  type: T,
  payload: P,
) =>
  z.object({
    type: z.literal(type),
    projectId: idSchema.nullable().optional(),
    undoneEventId: idSchema.nullable().optional(),
    payload,
  });

export const eventInputSchema = z.discriminatedUnion('type', [
  inputEvent('item.add', itemAddPayloadSchema),
  inputEvent('item.status', itemStatusPayloadSchema),
  inputEvent('item.reorder', itemReorderPayloadSchema),
  inputEvent('item.edit', itemEditPayloadSchema),
  inputEvent('item.delete', itemDeletePayloadSchema),
  inputEvent('item.restore', itemRestorePayloadSchema),
  inputEvent('item.purge', itemPurgePayloadSchema),
  inputEvent('item.snooze', itemSnoozePayloadSchema),
  inputEvent('item.move', itemMovePayloadSchema),
  inputEvent('undo', undoPayloadSchema),
]);
export type EventInput = z.input<typeof eventInputSchema>;
export type EventInputData = z.output<typeof eventInputSchema>;

export const snapshotSchema = z.object({
  version: z.literal(1),
  exportedAt: isoDateSchema,
  projects: z.array(projectSchema),
  items: z.array(itemSchema),
  events: z.array(eventRecordSchema),
  settings: z.array(settingSchema),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
