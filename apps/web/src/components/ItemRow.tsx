import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Item, ItemStatus, Project, TagColor } from '@octo/shared';
import {
  Check,
  ChevronDown,
  ExternalLink,
  GripVertical,
  Link2,
  ListChecks,
  ListPlus,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { relativeTime } from '../lib/time';
import { useEvents } from '../lib/useEvents';
import { hapticLight } from '../lib/capacitor';
import { useTagColors } from '../lib/useTagColors';
import { newId } from '../lib/uuid';

interface ItemRowProps {
  item: Item;
  projects: Project[];
  index: number;
  sortable?: boolean;
  resolving?: boolean;
  subItems?: Item[];
}

const kindIcons = {
  task: ListChecks,
  note: StickyNote,
  link: Link2,
};

const statusOrder: ItemStatus[] = ['open', 'doing', 'blocked', 'done'];

interface RowMetaProps {
  item: Item;
  subItems?: Item[];
  interactive?: boolean;
}

const tagColorChoices: { color: TagColor | null; label: string }[] = [
  { color: null, label: 'Default' },
  { color: 'plum', label: 'Plum' },
  { color: 'teal', label: 'Teal' },
  { color: 'amber', label: 'Amber' },
  { color: 'rose', label: 'Rose' },
];

function RowMeta({ item, subItems, interactive = false }: RowMetaProps) {
  const { colors, setColor } = useTagColors();
  const [pickerTag, setPickerTag] = useState<string | null>(null);
  const total = subItems?.length ?? 0;
  const completed = subItems?.filter((entry) => entry.status === 'done').length ?? 0;

  useEffect(() => {
    if (!pickerTag) return;

    function close(event: PointerEvent) {
      if (!(event.target as HTMLElement).closest('.tag-field')) setPickerTag(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setPickerTag(null);
    }

    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerTag]);

  return (
    <div className="row-meta">
      {item.tags.map((tag) => {
        const color = colors[tag];
        const open = pickerTag === tag;
        const className = `tag${color ? ` tag-${color}` : ''}`;

        return (
          <span className="tag-field" key={tag}>
            {interactive ? (
              <button
                type="button"
                className={className}
                onClick={() => setPickerTag(open ? null : tag)}
                aria-label={`Color for tag ${tag}`}
                aria-haspopup="menu"
                aria-expanded={open}
              >
                #{tag}
              </button>
            ) : (
              <span className={className}>#{tag}</span>
            )}
            {interactive && open && (
              <div className="tag-picker" role="menu" aria-label={`Color for #${tag}`}>
                {tagColorChoices.map(({ color: choice, label }) => (
                  <button
                    key={label}
                    type="button"
                    className={`tag-swatch${(color ?? null) === choice ? ' selected' : ''}`}
                    onClick={() => {
                      setColor.mutate({ tag, color: choice });
                      setPickerTag(null);
                    }}
                    aria-label={label}
                    title={label}
                  >
                    <span className={`swatch swatch-${choice ?? 'default'}`} />
                  </button>
                ))}
              </div>
            )}
          </span>
        );
      })}
      {item.status !== 'open' && item.status !== 'done' && (
        <span className={`status-pill ${item.status}`}>{item.status}</span>
      )}
      {total > 0 && (
        <span className="sub-progress" title={`${completed} of ${total} sub-items done`}>
          <ListChecks size={12} />
          {completed}/{total}
        </span>
      )}
      <time dateTime={item.createdAt}>{relativeTime(item.createdAt)}</time>
    </div>
  );
}

export function ItemRowPreview({ item }: { item: Item }) {
  const KindIcon = kindIcons[item.kind];
  const done = item.status === 'done';

  return (
    <div className={`row drag-preview${done ? ' is-done' : ''}`} aria-hidden="true">
      <span className="drag-handle">
        <GripVertical size={15} />
      </span>
      {item.kind === 'task' ? (
        <span className={`check${done ? ' checked' : ''}`}>
          <Check size={13} strokeWidth={3} />
        </span>
      ) : (
        <span className="kind-button-row">
          <KindIcon size={16} />
        </span>
      )}
      <div className="row-body">
        <span className="row-title">{item.title}</span>
        {item.kind === 'note' && item.body && item.body !== item.title && (
          <span className="row-note">{item.body}</span>
        )}
        <RowMeta item={item} />
      </div>
    </div>
  );
}

function SubItemRow({ item }: { item: Item }) {
  const events = useEvents();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.title);
  const cancelRename = useRef(false);
  const done = item.status === 'done';

  function toggle() {
    void hapticLight();
    events.mutate({
      type: 'item.status',
      projectId: item.projectId,
      payload: {
        itemId: item.id,
        status: done ? 'open' : 'done',
        title: item.title,
        previousStatus: item.status,
      },
    });
  }

  function startRename() {
    cancelRename.current = false;
    setDraft(item.title);
    setEditing(true);
  }

  function cancelEdit() {
    cancelRename.current = true;
    setEditing(false);
  }

  function saveRename() {
    const next = draft.trim();
    setEditing(false);
    if (!next || next === item.title) return;

    events.mutate({
      type: 'item.edit',
      projectId: item.projectId,
      payload: { itemId: item.id, title: next },
    });
  }

  function submitRename(event: FormEvent) {
    event.preventDefault();
    saveRename();
  }

  function remove() {
    events.mutate({
      type: 'item.delete',
      projectId: item.projectId,
      payload: { itemId: item.id },
    });
  }

  return (
    <li
      className={`subitem${done ? ' is-done' : ''}`}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={`check${done ? ' checked' : ''}`}
        onClick={toggle}
        aria-label={done ? `Reopen ${item.title}` : `Complete ${item.title}`}
        aria-pressed={done}
      >
        <Check size={11} strokeWidth={3} />
      </button>

      <div className="subitem-body">
        {editing ? (
          <form className="subitem-rename" onSubmit={submitRename}>
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  cancelEdit();
                }
              }}
              onBlur={(event) => {
                if (event.currentTarget.form?.contains(event.relatedTarget as Node)) return;
                if (cancelRename.current) {
                  cancelRename.current = false;
                  return;
                }
                saveRename();
              }}
              aria-label="Sub-item title"
            />
          </form>
        ) : (
          <span className="subitem-title">{item.title}</span>
        )}
      </div>

      <div className="subitem-actions">
        <button
          type="button"
          className="icon-button ghost"
          onClick={startRename}
          aria-label={`Rename ${item.title}`}
          title="Rename"
        >
          <Pencil size={13} />
        </button>
        <button
          type="button"
          className="icon-button ghost"
          onClick={remove}
          aria-label={`Delete ${item.title}`}
          title="Delete"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </li>
  );
}

export function ItemRow({
  item,
  projects,
  index,
  sortable = false,
  resolving = false,
  subItems = [],
}: ItemRowProps) {
  const events = useEvents();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.title);
  const [collapsed, setCollapsed] = useState(true);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState(item.body ?? '');
  const [addingChild, setAddingChild] = useState(false);
  const [childDraft, setChildDraft] = useState('');
  const rowRef = useRef<HTMLLIElement | null>(null);
  const pressTimer = useRef<number | null>(null);
  const cancelRename = useRef(false);
  const KindIcon = kindIcons[item.kind];
  const done = item.status === 'done';

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !sortable,
  });

  useEffect(() => {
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
  }, []);

  useEffect(
    () => () => {
      if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    },
    [],
  );

  function setRowRef(node: HTMLLIElement | null) {
    rowRef.current = node;
    setNodeRef(node);
  }

  function setStatus(status: ItemStatus) {
    setMenuOpen(false);
    if (status === item.status) return;
    void hapticLight();
    events.mutate({
      type: 'item.status',
      projectId: item.projectId,
      payload: {
        itemId: item.id,
        status,
        title: item.title,
        previousStatus: item.status,
      },
    });
  }

  function cycleStatus() {
    const current = statusOrder.indexOf(item.status);
    void hapticLight();
    setStatus(statusOrder[(current + 1) % statusOrder.length]!);
  }

  function move(projectId: string) {
    events.mutate({
      type: 'item.move',
      projectId: item.projectId,
      payload: { itemId: item.id, projectId: projectId === '' ? null : projectId },
    });
  }

  function remove() {
    events.mutate({
      type: 'item.delete',
      projectId: item.projectId,
      payload: { itemId: item.id },
    });
  }

  function startRename() {
    cancelRename.current = false;
    setDraft(item.title);
    setEditing(true);
  }

  function saveRename() {
    const next = draft.trim();
    setEditing(false);
    if (!next || next === item.title) return;

    events.mutate({
      type: 'item.edit',
      projectId: item.projectId,
      payload: { itemId: item.id, title: next },
    });
  }

  function submitRename(event: FormEvent) {
    event.preventDefault();
    saveRename();
  }

  function cancelEdit() {
    cancelRename.current = true;
    setEditing(false);
  }

  function startNote() {
    setNoteDraft(item.body ?? '');
    setNoteOpen(true);
  }

  function closeNote() {
    setNoteOpen(false);
  }

  function saveNote() {
    const next = noteDraft.trim();
    setNoteOpen(false);
    if (next === (item.body ?? '')) return;

    events.mutate({
      type: 'item.edit',
      projectId: item.projectId,
      payload: { itemId: item.id, body: next || null },
    });
  }

  function submitNote(event: FormEvent) {
    event.preventDefault();
    saveNote();
  }

  function toggleExpanded() {
    if (hasChildren) setCollapsed((value) => !value);
  }

  function handleBodyClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (editing || !hasChildren) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, form')) return;
    toggleExpanded();
  }

  function startAddChild() {
    setCollapsed(false);
    setAddingChild(true);
    setChildDraft('');
  }

  function cancelAddChild() {
    setAddingChild(false);
    setChildDraft('');
  }

  function submitChild(event: FormEvent) {
    event.preventDefault();
    const title = childDraft.trim();
    if (!title) {
      cancelAddChild();
      return;
    }

    events.mutate({
      type: 'item.add',
      projectId: item.projectId,
      payload: {
        itemId: newId(),
        parentId: item.id,
        kind: 'task',
        title,
      },
    });
    setChildDraft('');
  }

  const hasChildren = subItems.length > 0;
  const expanded = hasChildren && !collapsed;
  const panelOpen = (hasChildren || addingChild) && !collapsed;

  function startPress(event: ReactPointerEvent<HTMLLIElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('button, a, select, input, textarea, .drag-handle')) return;
    pressTimer.current = window.setTimeout(() => setMenuOpen(true), 550);
  }

  function cancelPress() {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  const dndTransform = CSS.Transform.toString(transform);
  const style = {
    animationDelay: `${Math.min(index, 4) * 32}ms`,
    transform: isDragging ? undefined : (dndTransform ?? undefined),
    transition,
  };

  return (
    <li
      ref={setRowRef}
      className={`row${done ? ' is-done' : ''}${isDragging ? ' is-dragging' : ''}${resolving ? ' is-resolving' : ''}${hasChildren || addingChild ? ' has-subitems' : ''}${noteOpen ? ' has-note' : ''}${menuOpen ? ' is-menu-open' : ''}`}
      style={style}
      onContextMenu={(event) => {
        if (editing) return;
        event.preventDefault();
        setMenuOpen(true);
      }}
      onPointerDown={startPress}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
    >
      {sortable && (
        <button
          type="button"
          className="drag-handle"
          aria-label="Drag to reorder"
          title="Drag to reorder"
          style={{ touchAction: 'none' }}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={15} />
        </button>
      )}

      <div className="row-leading">
        {item.kind === 'task' ? (
          <button
            type="button"
            className={`check${done ? ' checked' : ''}`}
            onClick={cycleStatus}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenuOpen(true);
            }}
            aria-label={`Status: ${item.status}. Click to cycle.`}
            aria-pressed={done}
            aria-haspopup="menu"
          >
            <Check size={13} strokeWidth={3} />
          </button>
        ) : (
          <button
            type="button"
            className="kind-button-row"
            onClick={cycleStatus}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenuOpen(true);
            }}
            aria-label={`Status: ${item.status}. Click to cycle.`}
            aria-haspopup="menu"
          >
            <KindIcon size={16} />
          </button>
        )}
        <button
          type="button"
          className="subitem-add-trigger icon-button ghost"
          onClick={startAddChild}
          aria-label="Add sub-item"
          title="Add sub-item"
        >
          <ListPlus size={15} />
        </button>
      </div>

      <div
        className={`row-body${editing ? ' is-editing' : ''}${hasChildren ? ' is-expandable' : ''}`}
        onClick={handleBodyClick}
      >
        {editing ? (
          <form className="row-rename" onSubmit={submitRename}>
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  cancelEdit();
                }
              }}
              onBlur={(event) => {
                if (event.currentTarget.form?.contains(event.relatedTarget as Node)) return;
                if (cancelRename.current) {
                  cancelRename.current = false;
                  return;
                }
                saveRename();
              }}
              aria-label="Entry title"
            />
            <button type="submit" className="icon-button ghost" aria-label="Save entry title">
              <Check size={14} />
            </button>
            <button
              type="button"
              className="icon-button ghost"
              onClick={cancelEdit}
              aria-label="Cancel rename"
            >
              <X size={14} />
            </button>
          </form>
        ) : (
          <div className="row-title-line">
            {hasChildren && (
              <button
                type="button"
                className="subitem-toggle"
                onClick={(event) => {
                  event.stopPropagation();
                  toggleExpanded();
                }}
                aria-expanded={expanded}
                aria-label={expanded ? 'Collapse sub-items' : 'Expand sub-items'}
              >
                <ChevronDown
                  size={14}
                  className={`subitem-chevron${expanded ? '' : ' is-collapsed'}`}
                />
              </button>
            )}
            {item.kind === 'link' && item.url ? (
              <a className="row-title" href={item.url} target="_blank" rel="noreferrer">
                {item.title}
                <ExternalLink size={13} className="external-icon" />
              </a>
            ) : (
              <span className="row-title">{item.title}</span>
            )}
          </div>
        )}
        {!editing && item.body && item.body !== item.title && (
          <span className="row-note">{item.body}</span>
        )}
        <RowMeta item={item} subItems={subItems} interactive />
      </div>

      <div className="row-actions">
        <select
          className="project-select"
          value={item.projectId ?? ''}
          onChange={(event) => move(event.target.value)}
          aria-label="Move entry to project"
          title="Move entry to project"
        >
          <option value="">Inbox</option>
          {projects
            .filter((project) => project.status === 'active')
            .map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
        </select>
        <button
          type="button"
          className={`icon-button ghost${noteOpen ? ' is-active' : ''}`}
          onClick={() => (noteOpen ? closeNote() : startNote())}
          aria-label={noteOpen ? 'Close note' : 'Edit note'}
          aria-expanded={noteOpen}
          title="Note"
        >
          <StickyNote size={15} />
        </button>
        <button
          type="button"
          className="icon-button ghost"
          onClick={startRename}
          aria-label="Rename entry"
          title="Rename entry"
        >
          <Pencil size={15} />
        </button>
        <button type="button" className="icon-button ghost" onClick={remove} aria-label="Delete entry">
          <Trash2 size={15} />
        </button>
      </div>

      {noteOpen && (
        <form className="row-note-editor" onSubmit={submitNote}>
          <textarea
            autoFocus
            value={noteDraft}
            onChange={(event) => setNoteDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                closeNote();
              }
            }}
            placeholder="Add a note or description"
            aria-label="Entry note"
            rows={2}
          />
          <div className="row-note-actions">
            <button type="submit" className="icon-button ghost" aria-label="Save note">
              <Check size={14} />
            </button>
            <button
              type="button"
              className="icon-button ghost"
              onClick={closeNote}
              aria-label="Cancel note"
            >
              <X size={14} />
            </button>
          </div>
        </form>
      )}

      {menuOpen && (
        <div className="status-menu" role="menu" aria-label="Set status">
          {statusOrder.map((status) => (
            <button
              key={status}
              type="button"
              role="menuitemradio"
              aria-checked={item.status === status}
              className={item.status === status ? 'selected' : ''}
              onClick={() => setStatus(status)}
            >
              {status}
            </button>
          ))}
        </div>
      )}

      {(hasChildren || addingChild) && (
        <div
          className={`subitem-collapse${panelOpen ? ' is-open' : ''}`}
          aria-hidden={panelOpen ? undefined : true}
        >
          <div className="subitem-collapse-inner">
            {hasChildren && (
              <ul className="subitem-list">
                {subItems.map((child) => (
                  <SubItemRow key={child.id} item={child} />
                ))}
              </ul>
            )}
            {addingChild && (
              <form className="subitem-add" onSubmit={submitChild}>
                <Plus size={13} />
                <input
                  autoFocus
                  value={childDraft}
                  onChange={(event) => setChildDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.stopPropagation();
                      cancelAddChild();
                    }
                  }}
                  onBlur={(event) => {
                    if (event.currentTarget.form?.contains(event.relatedTarget as Node)) return;
                    if (!childDraft.trim()) cancelAddChild();
                  }}
                  placeholder="Add a sub-item"
                  aria-label="New sub-item title"
                />
                <button type="submit" className="icon-button ghost" aria-label="Save sub-item">
                  <Check size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button ghost"
                  onClick={cancelAddChild}
                  aria-label="Cancel sub-item"
                >
                  <X size={14} />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
