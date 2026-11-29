import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import type { Item, Project } from '@octo/shared';
import { FilterBar, type StreamFilter } from './FilterBar';
import { ItemRow } from './ItemRow';

interface StreamProps {
  items: Item[] | undefined;
  projects: Project[];
  isLoading: boolean;
  emptyTitle: string;
  emptyHint: string;
  filter?: StreamFilter;
  onFilterChange?: (filter: StreamFilter) => void;
  sortable?: boolean;
  onReorder?: (itemId: string, beforeId: string | null, afterId: string | null) => void;
}

function matchesFilter(item: Item, filter: StreamFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'notes':
      return item.kind === 'note';
    case 'links':
      return item.kind === 'link';
    default:
      return item.status === filter;
  }
}

export function Stream({
  items,
  projects,
  isLoading,
  emptyTitle,
  emptyHint,
  filter = 'all',
  onFilterChange,
  sortable = false,
  onReorder,
}: StreamProps) {
  const [lingering, setLingering] = useState<Item[]>([]);
  const previous = useRef<Map<string, Item> | null>(null);
  const timers = useRef<number[]>([]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    setLingering([]);
    previous.current = null;
  }, [filter]);

  useEffect(() => {
    const current = new Map((items ?? []).map((item) => [item.id, item]));
    const last = previous.current;
    previous.current = current;

    if (!last || filter === 'all') return;

    const gone = [...last.values()].filter((item) => !current.has(item.id));
    if (!gone.length) return;

    setLingering((existing) => [...existing, ...gone]);
    const timer = window.setTimeout(() => {
      setLingering((existing) => existing.filter((item) => !gone.some((g) => g.id === item.id)));
    }, 400);
    timers.current.push(timer);
  }, [items, filter]);

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  const filtered = useMemo(
    () => (items ?? []).filter((item) => matchesFilter(item, filter)),
    [items, filter],
  );

  const visible = useMemo(() => {
    const shown = new Set(filtered.map((item) => item.id));
    return [...filtered, ...lingering.filter((item) => !shown.has(item.id))];
  }, [filtered, lingering]);

  const draggingEnabled = sortable && filter === 'all' && !isLoading;

  function handleDragEnd(event: DragEndEvent) {
    if (!onReorder || !draggingEnabled) return;

    const activeId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : null;
    if (!overId || activeId === overId) return;

    const ids = visible.map((item) => item.id);
    const from = ids.indexOf(activeId);
    const to = ids.indexOf(overId);
    if (from < 0 || to < 0) return;

    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, activeId);

    onReorder(activeId, next[to - 1] ?? null, next[to + 1] ?? null);
  }

  if (isLoading) {
    return (
      <>
        {onFilterChange && <FilterBar value={filter} onChange={onFilterChange} />}
        <ul className="stream" aria-busy="true">
          {[0, 1, 2, 3].map((index) => (
            <li key={index} className="skeleton skeleton-row" />
          ))}
        </ul>
      </>
    );
  }

  if (visible.length === 0) {
    return (
      <>
        {onFilterChange && <FilterBar value={filter} onChange={onFilterChange} />}
        <div className="empty-state">
          <div className="empty-mark">✳</div>
          <h2>{emptyTitle}</h2>
          <p>{emptyHint}</p>
        </div>
      </>
    );
  }

  const rows = (
    <ul className="stream">
      {visible.map((item, index) => (
        <ItemRow
          key={item.id}
          item={item}
          projects={projects}
          index={index}
          sortable={draggingEnabled}
          resolving={lingering.some((entry) => entry.id === item.id)}
        />
      ))}
    </ul>
  );

  return (
    <>
      {onFilterChange && <FilterBar value={filter} onChange={onFilterChange} />}
      {draggingEnabled ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={visible.map((item) => item.id)}
            strategy={verticalListSortingStrategy}
          >
            {rows}
          </SortableContext>
        </DndContext>
      ) : (
        rows
      )}
    </>
  );
}
