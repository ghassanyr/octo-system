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
import { remoteApi } from './remote-api';
import { localApi } from './offline/api';

export interface DigestEntry {
  itemId: string;
  title: string;
  completedAt: string;
}

export interface DigestRange {
  from: string;
  to: string;
}

type ApiClient = {
  projects: () => Promise<Project[]>;
  tagColors: () => Promise<TagColors>;
  setTagColor: (tag: string, color: TagColor | null) => Promise<TagColors>;
  createProject: (name: string) => Promise<Project>;
  renameProject: (id: string, name: string) => Promise<Project>;
  setOrderMode: (id: string, orderMode: OrderMode) => Promise<Project>;
  reorderProjects: (projectIds: string[]) => Promise<Project[]>;
  archiveProject: (id: string) => Promise<Project>;
  restoreProject: (id: string) => Promise<Project>;
  deleteProject: (id: string) => Promise<Project>;
  inbox: () => Promise<Item[]>;
  inboxOrder: () => Promise<OrderSetting>;
  setInboxOrder: (orderMode: OrderMode) => Promise<OrderSetting>;
  projectItems: (projectId: string) => Promise<Item[]>;
  search: (query: string, projectId?: string | null) => Promise<Item[]>;
  appendEvent: (input: EventInput) => Promise<EventRecord>;
  undo: (projectId?: string | null) => Promise<EventRecord | null>;
  redo: (projectId?: string | null) => Promise<EventRecord | null>;
  digest: (range?: DigestRange) => Promise<DigestEntry[]>;
  stale: (days?: number) => Promise<Item[]>;
  exportSnapshotJson?: () => Promise<string>;
  importSnapshot?: (json: string) => Promise<void>;
};

const isLocal = import.meta.env.VITE_DATA_SOURCE === 'local' || import.meta.env.MODE === 'local';

export const api: ApiClient = isLocal ? localApi : remoteApi;
