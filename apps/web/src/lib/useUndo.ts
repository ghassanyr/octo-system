import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../components/Toasts';
import { api } from './api';
import { isItemQuery, keys } from './queries';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Please try again.';
}

export function useUndo(projectId?: string | null) {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: () => api.undo(projectId ?? null),
    onSuccess: async (record) => {
      toast.push({
        title: record ? 'Undone' : 'Nothing left to undo',
        detail: record ? 'The last change was rolled back.' : undefined,
        tone: record ? 'success' : 'info',
      });
      await Promise.all([
        queryClient.invalidateQueries({ predicate: isItemQuery }),
        queryClient.invalidateQueries({ queryKey: keys.projects }),
        queryClient.invalidateQueries({ queryKey: keys.digest }),
        queryClient.invalidateQueries({ queryKey: keys.stale }),
      ]);
    },
    onError: (error) => {
      toast.push({ title: 'Could not undo', detail: message(error), tone: 'error' });
    },
  });
}
