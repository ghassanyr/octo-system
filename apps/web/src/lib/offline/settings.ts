import { orderModeSchema, type OrderMode } from '@octo/shared';
import type { OctoDatabase } from './db';

const INBOX_ORDER_KEY = 'inbox.orderMode';
const PROJECT_ORDER_KEY = 'projects.order';

export async function getInboxOrderMode(db: OctoDatabase): Promise<OrderMode> {
  const row = await db.settings.get(INBOX_ORDER_KEY);
  const parsed = orderModeSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : 'chronological';
}

export async function setInboxOrderMode(db: OctoDatabase, orderMode: OrderMode): Promise<void> {
  await db.settings.put({ key: INBOX_ORDER_KEY, value: orderMode });
}

export async function getProjectOrder(db: OctoDatabase): Promise<string[]> {
  const row = await db.settings.get(PROJECT_ORDER_KEY);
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

export async function setProjectOrder(db: OctoDatabase, projectIds: string[]): Promise<void> {
  await db.settings.put({
    key: PROJECT_ORDER_KEY,
    value: JSON.stringify(projectIds),
  });
}
