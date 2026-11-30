import { eq } from 'drizzle-orm';
import { orderModeSchema, type OrderMode } from '@octo/shared';
import type { Db } from './client.js';
import { settings } from './schema.js';

const INBOX_ORDER_KEY = 'inbox.orderMode';
const PROJECT_ORDER_KEY = 'projects.order';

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

export function getProjectOrder(db: Db): string[] {
  const row = db.select().from(settings).where(eq(settings.key, PROJECT_ORDER_KEY)).get();
  if (!row) return [];

  try {
    const parsed: unknown = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(
        parsed.filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    ];
  } catch {
    return [];
  }
}

export function setProjectOrder(db: Db, projectIds: string[]): void {
  const value = JSON.stringify(projectIds);
  db.insert(settings)
    .values({ key: PROJECT_ORDER_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run();
}
