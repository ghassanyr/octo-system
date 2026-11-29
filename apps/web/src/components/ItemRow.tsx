import type { Item, Project } from '@octo/shared';
import { Check, ExternalLink, Link2, ListChecks, StickyNote, Trash2 } from 'lucide-react';
import { relativeTime } from '../lib/time';
import { useEvents } from '../lib/useEvents';

interface ItemRowProps {
  item: Item;
  projects: Project[];
  index: number;
}

const kindIcons = {
  task: ListChecks,
  note: StickyNote,
  link: Link2,
};

export function ItemRow({ item, projects, index }: ItemRowProps) {
  const events = useEvents();
  const KindIcon = kindIcons[item.kind];
  const done = item.status === 'done';

  function toggleStatus() {
    const status = done ? 'open' : 'done';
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

  return (
    <li
      className={`row${done ? ' is-done' : ''}`}
      style={{ animationDelay: `${Math.min(index, 5) * 28}ms` }}
    >
      {item.kind === 'task' ? (
        <button
          type="button"
          className={`check${done ? ' checked' : ''}`}
          onClick={toggleStatus}
          aria-label={done ? 'Mark as not done' : 'Mark as done'}
          aria-pressed={done}
        >
          <Check size={13} strokeWidth={3} />
        </button>
      ) : (
        <span className={`kind-icon ${item.kind}`} aria-hidden="true">
          <KindIcon size={16} />
        </span>
      )}

      <div className="row-body">
        {item.kind === 'link' && item.url ? (
          <a className="row-title" href={item.url} target="_blank" rel="noreferrer">
            {item.title}
            <ExternalLink size={13} className="external-icon" />
          </a>
        ) : (
          <span className="row-title">{item.title}</span>
        )}
        {item.kind === 'note' && item.body && item.body !== item.title && (
          <span className="row-note">{item.body}</span>
        )}
        <div className="row-meta">
          {item.tags.map((tag) => (
            <span key={tag} className="tag">
              #{tag}
            </span>
          ))}
          {item.status !== 'open' && item.status !== 'done' && (
            <span className={`status-pill ${item.status}`}>{item.status}</span>
          )}
          <time dateTime={item.createdAt}>{relativeTime(item.createdAt)}</time>
        </div>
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
        <button type="button" className="icon-button ghost" onClick={remove} aria-label="Delete entry">
          <Trash2 size={15} />
        </button>
      </div>
    </li>
  );
}
