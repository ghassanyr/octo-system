export const keys = {
  projects: ['projects'] as const,
  inbox: ['inbox'] as const,
  inboxOrder: ['inbox-order'] as const,
  tagColors: ['tag-colors'] as const,
  projectItems: (projectId: string) => ['items', projectId] as const,
  digest: ['digest'] as const,
  digestRange: (from: string, to: string) => ['digest', from, to] as const,
  stale: ['stale'] as const,
  search: (projectId: string | null, query: string) =>
    ['search', projectId ?? 'all', query] as const,
};

export function isItemQuery(query: { queryKey: readonly unknown[] }): boolean {
  return ['items', 'inbox', 'search'].includes(String(query.queryKey[0]));
}
