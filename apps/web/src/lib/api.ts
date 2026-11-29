import type { EventInput, EventRecord, Item, OrderMode, Project } from '@octo/shared';

export interface DigestEntry {
  itemId: string;
  title: string;
  completedAt: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed (${response.status})`);
  }

  return response.json() as Promise<T>;
}

export const api = {
  projects: () => request<Project[]>('/projects'),

  createProject: (name: string) =>
    request<Project>('/projects', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  renameProject: (id: string, name: string) =>
    request<Project>(`/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  setOrderMode: (id: string, orderMode: OrderMode) =>
    request<Project>(`/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ orderMode }),
    }),

  archiveProject: (id: string) => request<Project>(`/projects/${id}/archive`, { method: 'POST' }),
  restoreProject: (id: string) => request<Project>(`/projects/${id}/restore`, { method: 'POST' }),

  inbox: () => request<Item[]>('/inbox'),
  projectItems: (projectId: string) => request<Item[]>(`/projects/${projectId}/items`),
  search: (query: string) => request<Item[]>(`/search?q=${encodeURIComponent(query)}`),

  appendEvent: (input: EventInput) =>
    request<EventRecord>('/events', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  undo: (projectId?: string | null) =>
    request<EventRecord | null>('/undo', {
      method: 'POST',
      body: JSON.stringify({ projectId: projectId ?? null }),
    }),

  digest: () => request<DigestEntry[]>('/review/digest'),
  stale: () => request<Item[]>('/review/stale'),
};
