import { useEffect, useRef, useState, type FormEvent } from 'react';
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
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Archive, Check, GripVertical, MoreVertical, Pencil, Trash2, X } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import type { Project } from '@octo/shared';
import { hapticMedium } from '../lib/capacitor';

interface ProjectNavListProps {
  projects: Project[];
  onNavigate?: (() => void) | undefined;
  onReorder: (projectIds: string[]) => void;
  onRename: (projectId: string, name: string) => void;
  onArchive: (projectId: string) => void;
  onDelete: (projectId: string) => void;
  disabled?: boolean;
}

interface ProjectNavItemProps {
  project: Project;
  onNavigate?: (() => void) | undefined;
  onRename: (projectId: string, name: string) => void;
  onArchive: (projectId: string) => void;
  onDelete: (projectId: string) => void;
  sortable: boolean;
  disabled: boolean;
}

function ProjectNavItem({
  project,
  onNavigate,
  onRename,
  onArchive,
  onDelete,
  sortable,
  disabled,
}: ProjectNavItemProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(project.name);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: project.id,
    disabled: disabled || !sortable || editing || menuOpen,
  });

  useEffect(() => {
    if (!menuOpen) return;

    function close(event: PointerEvent) {
      if (!rowRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }

    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  function startRename() {
    setMenuOpen(false);
    setDraft(project.name);
    setEditing(true);
  }

  function cancelRename() {
    setEditing(false);
    setDraft(project.name);
  }

  function submitRename(event: FormEvent) {
    event.preventDefault();
    const next = draft.trim();
    setEditing(false);
    if (next && next !== project.name) onRename(project.id, next);
  }

  return (
    <div
      ref={(node) => {
        rowRef.current = node;
        setNodeRef(node);
      }}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`project-nav-row${sortable ? ' is-sortable' : ''}${isDragging ? ' is-dragging' : ''}${editing ? ' is-editing' : ''}`}
    >
      {editing ? (
        <form className="sidebar-rename" onSubmit={submitRename}>
          <input
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                cancelRename();
              }
            }}
            aria-label={`Rename ${project.name}`}
          />
          <button type="submit" className="icon-button" aria-label="Save name">
            <Check size={13} />
          </button>
          <button
            type="button"
            className="icon-button ghost"
            onClick={cancelRename}
            aria-label="Cancel rename"
          >
            <X size={13} />
          </button>
        </form>
      ) : (
        <>
          <NavLink
            to={`/p/${project.id}`}
            onClick={onNavigate}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenuOpen(true);
            }}
            className={({ isActive }) => `nav-link project-link${isActive ? ' active' : ''}`}
          >
            <span className="truncate">{project.name}</span>
          </NavLink>
          {sortable && (
            <button
              type="button"
              className="sidebar-project-handle"
              {...attributes}
              {...listeners}
              disabled={disabled}
              aria-label={`Reorder ${project.name}`}
              title={`Drag ${project.name} to reorder`}
            >
              <GripVertical size={13} />
            </button>
          )}
          <button
            type="button"
            className="sidebar-project-menu-trigger"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((open) => !open);
            }}
            onPointerDown={(event) => event.stopPropagation()}
            aria-label={`Actions for ${project.name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="Project actions"
          >
            <MoreVertical size={14} />
          </button>
          {menuOpen && (
            <div className="project-menu" role="menu" aria-label={`${project.name} actions`}>
              <button type="button" role="menuitem" onClick={startRename}>
                <Pencil size={13} />
                Rename
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onArchive(project.id);
                }}
              >
                <Archive size={13} />
                Archive
              </button>
              <button
                type="button"
                role="menuitem"
                className="danger"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete(project.id);
                }}
              >
                <Trash2 size={13} />
                Delete
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ProjectNavPreview({ project }: { project: Project }) {
  return (
    <div className="project-nav-row project-drag-preview is-sortable" aria-hidden="true">
      <span className="sidebar-project-handle is-visible">
        <GripVertical size={13} />
      </span>
      <div className="nav-link project-link">
        <span className="truncate">{project.name}</span>
      </div>
    </div>
  );
}

export function ProjectNavList({
  projects,
  onNavigate,
  onReorder,
  onRename,
  onArchive,
  onDelete,
  disabled = false,
}: ProjectNavListProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeWidth, setActiveWidth] = useState<number | null>(null);
  const sortable = projects.length > 1;
  const activeProject = activeId ? projects.find((project) => project.id === activeId) : undefined;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function resetDrag() {
    setActiveId(null);
    setActiveWidth(null);
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
    setActiveWidth(event.active.rect.current.initial?.width ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    resetDrag();
    const overId = event.over ? String(event.over.id) : null;
    const draggedId = String(event.active.id);
    if (!overId || draggedId === overId) return;

    const ids = projects.map((project) => project.id);
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(overId);
    if (from < 0 || to < 0) return;

    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, draggedId);
    void hapticMedium();
    onReorder(next);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragCancel={resetDrag}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={projects.map((project) => project.id)}
        strategy={verticalListSortingStrategy}
      >
        {projects.map((project) => (
          <ProjectNavItem
            key={project.id}
            project={project}
            onNavigate={onNavigate}
            onRename={onRename}
            onArchive={onArchive}
            onDelete={onDelete}
            sortable={sortable}
            disabled={disabled}
          />
        ))}
      </SortableContext>
      {typeof document !== 'undefined' &&
        createPortal(
          <DragOverlay dropAnimation={null}>
            {activeProject ? (
              <div style={{ width: activeWidth ?? undefined }}>
                <ProjectNavPreview project={activeProject} />
              </div>
            ) : null}
          </DragOverlay>,
          document.body,
        )}
    </DndContext>
  );
}
