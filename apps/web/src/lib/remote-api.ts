import type {
  EventInput,
  EventRecord,
  Item,
  OrderMode,
  OrderSetting,
  Project,
  TagColor,
  TagColors,
} from '@octo/shared';

export interface DigestEntry {
  itemId: string;
  title: string;
  completedAt: string;
}

export interface DigestRange {
  from: string;
  to: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (response.status === 401 && typeof window !== 'undefined') {
    window.location.assign('/login');
    throw new Error('Session expired');
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed (${response.status})`);
  }

  return response.json() as Promise<T>;
}

export const remoteApi = {
  projects: () => request<Project[]>('/projects'),

  tagColors: () => request<TagColors>('/tags/colors'),

  setTagColor: (tag: string, color: TagColor | null) =>
    request<TagColors>('/tags/colors', {
      method: 'PATCH',
      body: JSON.stringify({ tag, color }),
    }),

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

  reorderProjects: (projectIds: string[]) =>
    request<Project[]>('/projects/order', {
      method: 'PATCH',
      body: JSON.stringify({ projectIds }),
    }),

  archiveProject: (id: string) => request<Project>(`/projects/${id}/archive`, { method: 'POST' }),
  restoreProject: (id: string) => request<Project>(`/projects/${id}/restore`, { method: 'POST' }),
  deleteProject: (id: string) => request<Project>(`/projects/${id}`, { method: 'DELETE' }),

  inbox: () => request<Item[]>('/inbox'),
  inboxOrder: () => request<OrderSetting>('/inbox/order'),
  setInboxOrder: (orderMode: OrderMode) =>
    request<OrderSetting>('/inbox/order', {
      method: 'PATCH',
      body: JSON.stringify({ orderMode }),
    }),
  projectItems: (projectId: string) => request<Item[]>(`/projects/${projectId}/items`),
  search: (query: string, projectId?: string | null) => {
    const params = new URLSearchParams({ q: query });
    if (projectId) params.set('projectId', projectId);
    return request<Item[]>(`/search?${params}`);
  },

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

  redo: (projectId?: string | null) =>
    request<EventRecord | null>('/redo', {
      method: 'POST',
      body: JSON.stringify({ projectId: projectId ?? null }),
    }),

  digest: (range?: DigestRange) => {
    const params = new URLSearchParams();
    if (range) {
      params.set('from', range.from);
      params.set('to', range.to);
    }
    const query = params.size ? `?${params}` : '';
    return request<DigestEntry[]>(`/review/digest${query}`);
  },
  stale: (days = 14) => request<Item[]>(`/review/stale?days=${days}`),
};
