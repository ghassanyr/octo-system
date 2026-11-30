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
    items?.filter((item) => item.id !== itemId && item.parentId !== itemId),
  );
}

export function moveChildren(
  queryClient: QueryClient,
  parentId: string,
  projectId: string | null,
): void {
  queryClient.setQueriesData<Item[]>({ predicate: isItemQuery }, (items) =>
    items?.map((item) =>
      item.parentId === parentId ? { ...item, projectId } : item,
    ),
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

export function reorderItem(
  queryClient: QueryClient,
  itemId: string,
  beforeId: string | null,
  afterId: string | null,
  updatedAt: string,
): void {
  queryClient.setQueriesData<Item[]>({ predicate: isItemQuery }, (items) => {
    if (!items?.some((item) => item.id === itemId)) return items;

    const moving = items.find((item) => item.id === itemId)!;
    const without = items.filter((item) => item.id !== itemId);
    const anchor = afterId ?? beforeId;
    const anchorIndex = anchor ? without.findIndex((item) => item.id === anchor) : -1;
    const insertAt =
      anchorIndex === -1
        ? without.length
        : anchor === afterId
          ? anchorIndex
          : anchorIndex + 1;

    const moved: Item = { ...moving, updatedAt };
    return [...without.slice(0, insertAt), moved, ...without.slice(insertAt)];
  });
}
