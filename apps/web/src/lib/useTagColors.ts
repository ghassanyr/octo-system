import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TagColor, TagColors } from '@octo/shared';
import { api } from './api';
import { keys } from './queries';

interface SetTagColorInput {
  tag: string;
  color: TagColor | null;
}

export function useTagColors() {
  const queryClient = useQueryClient();
  const colors = useQuery({ queryKey: keys.tagColors, queryFn: api.tagColors });

  const setColor = useMutation({
    mutationFn: ({ tag, color }: SetTagColorInput) => api.setTagColor(tag, color),
    onMutate: async ({ tag, color }) => {
      await queryClient.cancelQueries({ queryKey: keys.tagColors });
      const previous = queryClient.getQueryData<TagColors>(keys.tagColors);
      queryClient.setQueryData<TagColors>(keys.tagColors, (current) => {
        const next = { ...(current ?? {}) };
        if (color === null) delete next[tag];
        else next[tag] = color;
        return next;
      });
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(keys.tagColors, context.previous);
    },
    onSuccess: (next) => queryClient.setQueryData(keys.tagColors, next),
  });

  return { colors: colors.data ?? {}, setColor };
}
