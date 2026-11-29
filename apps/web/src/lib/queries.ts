export const keys = {
  projects: ['projects'] as const,
  inbox: ['inbox'] as const,
  projectItems: (projectId: string) => ['items', projectId] as const,
  digest: ['digest'] as const,
  stale: ['stale'] as const,
};

export function isItemQuery(query: { queryKey: readonly unknown[] }): boolean {
  return query.queryKey[0] === 'items' || query.queryKey[0] === 'inbox';
}
