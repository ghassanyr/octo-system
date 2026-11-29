import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { isItemQuery, keys } from './queries';

export function useUndo(projectId?: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.undo(projectId ?? null),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ predicate: isItemQuery }),
        queryClient.invalidateQueries({ queryKey: keys.projects }),
        queryClient.invalidateQueries({ queryKey: keys.digest }),
        queryClient.invalidateQueries({ queryKey: keys.stale }),
      ]);
    },
  });
}

export function useUndoShortcut(projectId?: string | null) {
  const undo = useUndo(projectId);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'z') return;

      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;

      event.preventDefault();
      undo.mutate();
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo.mutate]);

  return undo;
}
