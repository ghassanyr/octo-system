import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redo2, RotateCcw, Search, Undo2 } from 'lucide-react';
import type { OrderMode } from '@octo/shared';
import { Composer } from '../components/Composer';
import type { StreamFilter } from '../components/FilterBar';
import { Stream } from '../components/Stream';
import { useToast } from '../components/Toasts';
import { api } from '../lib/api';
import { keys } from '../lib/queries';
import { useEvents } from '../lib/useEvents';
import { useRedo } from '../lib/useRedo';
import { useUndo } from '../lib/useUndo';

export function InboxPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StreamFilter>('all');
  const queryClient = useQueryClient();
  const toast = useToast();
  const undo = useUndo(null);
  const redo = useRedo(null);
  const events = useEvents();
  const projects = useQuery({ queryKey: keys.projects, queryFn: api.projects });
  const inbox = useQuery({ queryKey: keys.inbox, queryFn: api.inbox });
  const order = useQuery({ queryKey: keys.inboxOrder, queryFn: api.inboxOrder });
  const results = useQuery({
    queryKey: keys.search(null, search.trim()),
    queryFn: () => api.search(search.trim()),
    enabled: search.trim().length > 0,
  });

  const orderMode = useMutation({
    mutationFn: (mode: OrderMode) => api.setInboxOrder(mode),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.inbox }),
        queryClient.invalidateQueries({ queryKey: keys.inboxOrder }),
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

  const searching = search.trim().length > 0;
  const items = searching ? results.data : inbox.data;
  const entryCount = (items ?? []).filter((item) => item.parentId === null).length;
  const isLoading = searching ? results.isPending : inbox.isPending;
  const error = projects.error ?? (searching ? results.error : inbox.error);
  const manual = order.data?.orderMode === 'manual';

  function patchOrderMode(mode: OrderMode) {
    queryClient.setQueryData(keys.inboxOrder, { orderMode: mode });
  }

  function handleReorder(itemId: string, beforeId: string | null, afterId: string | null) {
    patchOrderMode('manual');
    events.mutate({
      type: 'item.reorder',
      projectId: null,
      payload: { itemId, beforeId, afterId },
    });
  }

  function resetOrder() {
    patchOrderMode('chronological');
    toast.push({ title: 'Back to newest first', tone: 'info' });
    void orderMode.mutateAsync('chronological');
  }

  function retry() {
    if (projects.isError) void projects.refetch();
    if (order.isError) void order.refetch();
    if (searching && results.isError) void results.refetch();
    if (!searching && inbox.isError) void inbox.refetch();
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Everything uncategorised</p>
          <h1>Inbox</h1>
          <p className="page-subtitle">Capture first. Decide which project it belongs to later.</p>
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search everything"
            aria-label="Search everything"
          />
        </label>
      </header>

      <Composer projectId={null} projects={projects.data ?? []} />

      <section className="stream-section">
        <div className="stream-heading">
          <div className="stream-tools">
            <h2>{searching ? 'Search results' : 'Recent entries'}</h2>
            {!searching && (
              <span className="order-state">{manual ? 'Manual order' : 'Newest first'}</span>
            )}
          </div>
          <div className="stream-actions">
            {!searching && manual && (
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
        <Stream
          items={items}
          projects={projects.data ?? []}
          isLoading={isLoading || order.isPending}
          filter={filter}
          onFilterChange={setFilter}
          sortable={!searching}
          onReorder={handleReorder}
          error={error ?? order.error}
          onRetry={retry}
          resetKey={search.trim()}
          emptyTitle={searching ? 'Nothing found' : 'Inbox zero'}
          emptyHint={
            searching ? 'Try a different word or clear the search.' : 'Add a thought above to get started.'
          }
        />
      </section>
    </div>
  );
}
