import { eq } from 'drizzle-orm';
import { orderModeSchema, type OrderMode } from '@octo/shared';
import type { Db } from './client.js';
import { settings } from './schema.js';

const INBOX_ORDER_KEY = 'inbox.orderMode';

export function getInboxOrderMode(db: Db): OrderMode {
  const row = db.select().from(settings).where(eq(settings.key, INBOX_ORDER_KEY)).get();
  const parsed = orderModeSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : 'chronological';
}

export function setInboxOrderMode(db: Db, orderMode: OrderMode): void {
  db.insert(settings)
    .values({ key: INBOX_ORDER_KEY, value: orderMode })
    .onConflictDoUpdate({ target: settings.key, set: { value: orderMode } })
    .run();
}
