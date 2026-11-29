import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { EventInput, Item } from '@octo/shared';
import { api } from './api';
import { addItem, patchItem, removeItem, reorderItem } from './cache';
import { isItemQuery, keys } from './queries';

function optimisticItem(input: Extract<EventInput, { type: 'item.add' }>): Item {
  const now = new Date().toISOString();
  const payload = input.payload;

  return {
    id: payload.itemId,
    projectId: input.projectId ?? null,
    kind: payload.kind,
    title: payload.title,
    body: payload.body ?? null,
    url: payload.url ?? null,
    status: 'open',
    tags: payload.tags ?? [],
    rank: 'a0',
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    deletedAt: null,
  };
}

export function useEvents() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: EventInput) => api.appendEvent(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ predicate: isItemQuery });
      const now = new Date().toISOString();

      switch (input.type) {
        case 'item.add':
          addItem(queryClient, optimisticItem(input), input.projectId ?? null);
          break;
        case 'item.status':
          patchItem(queryClient, input.payload.itemId, {
            status: input.payload.status,
            updatedAt: now,
            completedAt: input.payload.status === 'done' ? now : null,
          });
          break;
        case 'item.reorder':
          reorderItem(
            queryClient,
            input.payload.itemId,
            input.payload.beforeId ?? null,
            input.payload.afterId ?? null,
            now,
          );
          break;
        case 'item.move':
          patchItem(queryClient, input.payload.itemId, {
            projectId: input.payload.projectId,
            updatedAt: now,
          });
          break;
        case 'item.edit': {
          const patch: Partial<Item> = { updatedAt: now };
          if (input.payload.title !== undefined) patch.title = input.payload.title;
          if (input.payload.body !== undefined) patch.body = input.payload.body;
          if (input.payload.url !== undefined) patch.url = input.payload.url;
          if (input.payload.tags !== undefined) patch.tags = input.payload.tags;
          patchItem(queryClient, input.payload.itemId, patch);
          break;
        }
        case 'item.snooze':
          patchItem(queryClient, input.payload.itemId, {
            updatedAt: input.payload.at ?? now,
          });
          break;
        case 'item.delete':
          removeItem(queryClient, input.payload.itemId);
          break;
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ predicate: isItemQuery });
      void queryClient.invalidateQueries({ queryKey: keys.digest });
      void queryClient.invalidateQueries({ queryKey: keys.stale });
    },
  });
}
