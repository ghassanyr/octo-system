import type { QueryClient } from '@tanstack/react-query';
import type { Item } from '@octo/shared';
import { isItemQuery, keys } from './queries';

export function patchItem(queryClient: QueryClient, itemId: string, patch: Partial<Item>): void {
  queryClient.setQueriesData<Item[]>({ predicate: isItemQuery }, (items) =>
    items?.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
  );
}

export function removeItem(queryClient: QueryClient, itemId: string): void {
  queryClient.setQueriesData<Item[]>({ predicate: isItemQuery }, (items) =>
    items?.filter((item) => item.id !== itemId),
  );
}

export function addItem(
  queryClient: QueryClient,
  item: Item,
  projectId: string | null,
): void {
  const targetKey = projectId === null ? keys.inbox : keys.projectItems(projectId);
  queryClient.setQueryData<Item[]>(targetKey, (items) => [item, ...(items ?? [])]);
}
