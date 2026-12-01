import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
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
import { ItemRow, ItemRowPreview } from './ItemRow';
import { ErrorState } from './StateViews';
import { hapticMedium } from '../lib/capacitor';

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
  error?: unknown;
  onRetry?: () => void;
  resetKey?: string;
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

const RESOLVE_DELAY = 400;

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
  error,
  onRetry,
  resetKey,
}: StreamProps) {
  const [lingering, setLingering] = useState<Item[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const previousVisible = useRef<Map<string, Item> | null>(null);
  const timers = useRef<number[]>([]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const allItems = useMemo(() => items ?? [], [items]);
  const rootItems = useMemo(() => {
    const present = new Set(allItems.map((item) => item.id));
    return allItems.filter(
      (item) => item.parentId === null || !present.has(item.parentId),
    );
  }, [allItems]);
  const childrenByParent = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const item of allItems) {
      if (!item.parentId) continue;
      const siblings = map.get(item.parentId);
      if (siblings) siblings.push(item);
      else map.set(item.parentId, [item]);
    }
    for (const siblings of map.values()) {
      siblings.sort(
        (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      );
    }
    return map;
  }, [allItems]);

  const filtered = useMemo(
    () => rootItems.filter((item) => matchesFilter(item, filter)),
    [rootItems, filter],
  );

  useEffect(() => {
    setLingering([]);
    setActiveId(null);
    previousVisible.current = null;
  }, [filter, resetKey]);

  useEffect(() => {
    const allById = new Map((items ?? []).map((item) => [item.id, item]));
    const visibleById = new Map(filtered.map((item) => [item.id, item]));
    const last = previousVisible.current;
    previousVisible.current = visibleById;

    if (!last || filter === 'all' || isLoading) return;

    const completed = [...last.values()]
      .map((item) => allById.get(item.id))
      .filter(
        (item): item is Item =>
          item !== undefined && item.status === 'done' && !visibleById.has(item.id),
      );

    if (!completed.length) return;

    setLingering((existing) => [
      ...existing.filter((entry) => !completed.some((item) => item.id === entry.id)),
      ...completed,
    ]);

    const timer = window.setTimeout(() => {
      setLingering((existing) =>
        existing.filter((entry) => !completed.some((item) => item.id === entry.id)),
      );
    }, RESOLVE_DELAY);
    timers.current.push(timer);
  }, [filtered, items, filter, isLoading]);

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  const visible = useMemo(() => {
    const shown = new Set(filtered.map((item) => item.id));
    return [...filtered, ...lingering.filter((item) => !shown.has(item.id))];
  }, [filtered, lingering]);

  const draggingEnabled = sortable && filter === 'all' && !isLoading;
  const activeItem = activeId ? visible.find((item) => item.id === activeId) : undefined;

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

    void hapticMedium();
    onReorder(activeId, next[to - 1] ?? null, next[to + 1] ?? null);
  }

  const filters = onFilterChange && (
    <FilterBar value={filter} onChange={onFilterChange} />
  );

  if (error) {
    return (
      <>
        {filters}
        <ErrorState title="Could not load entries" error={error} onRetry={onRetry} />
      </>
    );
  }

  if (isLoading) {
    return (
      <>
        {filters}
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
        {filters}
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
          subItems={childrenByParent.get(item.id) ?? []}
        />
      ))}
    </ul>
  );

  return (
    <>
      {filters}
      {draggingEnabled ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={(event) => setActiveId(String(event.active.id))}
          onDragCancel={() => setActiveId(null)}
          onDragEnd={(event) => {
            setActiveId(null);
            handleDragEnd(event);
          }}
        >
          <SortableContext
            items={visible.map((item) => item.id)}
            strategy={verticalListSortingStrategy}
          >
            {rows}
          </SortableContext>
          {typeof document !== 'undefined' &&
            createPortal(
              <DragOverlay dropAnimation={null}>
                {activeItem ? <ItemRowPreview item={activeItem} /> : null}
              </DragOverlay>,
              document.body,
            )}
        </DndContext>
      ) : (
        rows
      )}
    </>
  );
}
