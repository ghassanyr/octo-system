import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Check, Pencil, Redo2, RotateCcw, Search, Undo2, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import type { OrderMode, Project } from '@octo/shared';
import { Composer } from '../components/Composer';
import type { StreamFilter } from '../components/FilterBar';
import { ErrorState } from '../components/StateViews';
import { Stream } from '../components/Stream';
import { useToast } from '../components/Toasts';
import { api } from '../lib/api';
import { keys } from '../lib/queries';
import { useEvents } from '../lib/useEvents';
import { useRedo } from '../lib/useRedo';
import { useUndo } from '../lib/useUndo';

export function ProjectPage() {
  const { projectId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const projects = useQuery({ queryKey: keys.projects, queryFn: api.projects });
  const project = projects.data?.find((entry) => entry.id === projectId);
  const items = useQuery({
    queryKey: keys.projectItems(projectId),
    queryFn: () => api.projectItems(projectId),
    enabled: Boolean(project),
  });
  const events = useEvents();
  const undo = useUndo(projectId);
  const redo = useRedo(projectId);
  const [filter, setFilter] = useState<StreamFilter>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');

  const searching = search.trim().length > 0;
  const results = useQuery({
    queryKey: keys.search(projectId, search.trim()),
    queryFn: () => api.search(search.trim(), projectId),
    enabled: searching,
  });
  const visibleItems = searching ? results.data : items.data;
  const entryCount = (visibleItems ?? []).filter((item) => item.parentId === null).length;
  const isLoading = projects.isPending || (searching ? results.isPending : items.isPending);
  const error = projects.error ?? (searching ? results.error : items.error);

  const rename = useMutation({
    mutationFn: (nextName: string) => api.renameProject(projectId, nextName),
    onSuccess: async (updated) => {
      toast.push({ title: `${updated.name} saved` });
      await queryClient.invalidateQueries({ queryKey: keys.projects });
      setEditing(false);
    },
    onError: (error) => {
      toast.push({
        title: 'Could not rename project',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  const archive = useMutation({
    mutationFn: () => api.archiveProject(projectId),
    onSuccess: async (archived) => {
      toast.push({ title: `${archived.name} archived` });
      await queryClient.invalidateQueries({ queryKey: keys.projects });
      navigate('/');
    },
    onError: (error) => {
      toast.push({
        title: 'Could not archive project',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  const orderMode = useMutation({
    mutationFn: (mode: OrderMode) => api.setOrderMode(projectId, mode),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.projects }),
        queryClient.invalidateQueries({ queryKey: keys.projectItems(projectId) }),
      ]);
    },
    onError: (error) => {
      toast.push({
        title: 'Could not save order',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  function patchOrderMode(mode: OrderMode) {
    queryClient.setQueryData<Project[]>(keys.projects, (list) =>
      list?.map((entry) => (entry.id === projectId ? { ...entry, orderMode: mode } : entry)),
    );
  }

  function handleReorder(itemId: string, beforeId: string | null, afterId: string | null) {
    patchOrderMode('manual');
    events.mutate(
      {
        type: 'item.reorder',
        projectId,
        payload: { itemId, beforeId, afterId },
      },
      {
        onSuccess: () => {
          void orderMode.mutateAsync('manual');
        },
      },
    );
  }

  function resetOrder() {
    patchOrderMode('chronological');
    toast.push({ title: 'Back to newest first', tone: 'info' });
    void orderMode.mutateAsync('chronological');
  }

  function submitRename(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) rename.mutate(name.trim());
  }

  function retry() {
    if (projects.isError) void projects.refetch();
    if (searching && results.isError) void results.refetch();
    if (!searching && items.isError) void items.refetch();
  }

  if (!project && !projects.isPending && !projects.isError) {
    return (
      <div className="page" key={projectId}>
        <header className="page-header">
          <div>
            <p className="eyebrow">Project</p>
            <h1>Not found</h1>
          </div>
        </header>
        <ErrorState
          title="That project is not here"
          hint="It may have been removed from this database."
          onRetry={() => void projects.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="page" key={projectId}>
      <header className="page-header">
        <div>
          <p className="eyebrow">Project</p>
          {editing ? (
            <form className="rename-form" onSubmit={submitRename}>
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setEditing(false);
                }}
                aria-label="Project name"
              />
              <button type="submit" className="icon-button" aria-label="Save name" disabled={!name.trim()}>
                <Check size={16} />
              </button>
              <button type="button" className="icon-button" onClick={() => setEditing(false)} aria-label="Cancel">
                <X size={16} />
              </button>
            </form>
          ) : (
            <h1>
              {project?.name ?? 'Project'}
              <button
                type="button"
                className="icon-button ghost rename-trigger"
                aria-label="Rename project"
                onClick={() => {
                  setName(project?.name ?? '');
                  setEditing(true);
                }}
              >
                <Pencil size={14} />
              </button>
            </h1>
          )}
          <p className="page-subtitle">
            {project?.description ?? 'A running log of what is happening and what is done.'}
          </p>
        </div>
        <button
          type="button"
          className="quiet-button"
          onClick={() => archive.mutate()}
          disabled={archive.isPending}
        >
          <Archive size={15} />
          {archive.isPending ? 'Archiving…' : 'Archive'}
        </button>
      </header>

      <Composer projectId={projectId} projects={projects.data ?? []} />

      <section className="stream-section">
        <div className="stream-heading">
          <div className="stream-tools">
            <h2>Stream</h2>
            <span className="order-state">
              {project?.orderMode === 'manual' ? 'Manual order' : 'Newest first'}
            </span>
          </div>
          <div className="stream-actions">
            {project?.orderMode === 'manual' && (
              <button type="button" className="text-button" onClick={resetOrder}>
                <RotateCcw size={14} />
                Reset order
              </button>
            )}
            <button
              type="button"
              className="text-button"
              onClick={() => undo.mutate()}
              disabled={undo.isPending}
              title="Undo last action (Ctrl+Z)"
            >
              <Undo2 size={14} />
              Undo
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => redo.mutate()}
              disabled={redo.isPending}
              title="Redo last undone action (Ctrl+Shift+Z)"
            >
              <Redo2 size={14} />
              Redo
            </button>
            <span>{entryCount} entries</span>
          </div>
        </div>
        <label className="search-field project-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search this project, including history"
            aria-label="Search this project"
          />
        </label>
        <Stream
          items={visibleItems}
          projects={projects.data ?? []}
          isLoading={isLoading}
          filter={filter}
          onFilterChange={setFilter}
          sortable={!searching}
          onReorder={handleReorder}
          error={error}
          onRetry={retry}
          resetKey={search.trim()}
          emptyTitle={searching ? 'Nothing found here' : 'A fresh page'}
          emptyHint={
            searching
              ? 'Try a different word or clear the search.'
              : 'Add the first task, note, or link above.'
          }
        />
      </section>
    </div>
  );
}
