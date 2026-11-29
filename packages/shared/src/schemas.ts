import { z } from 'zod';

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  time: z.iso.datetime(),
  uptime: z.number().nonnegative(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const itemKindSchema = z.enum(['task', 'note', 'link']);
export type ItemKind = z.infer<typeof itemKindSchema>;

export const itemStatusSchema = z.enum(['open', 'doing', 'blocked', 'done']);
export type ItemStatus = z.infer<typeof itemStatusSchema>;

export const eventTypeSchema = z.enum([
  'item.add',
  'item.status',
  'item.reorder',
  'item.edit',
  'item.delete',
  'item.restore',
  'item.snooze',
  'item.move',
  'undo',
]);
export type EventType = z.infer<typeof eventTypeSchema>;
