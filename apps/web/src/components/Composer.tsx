import { useState, type FormEvent, type KeyboardEvent } from 'react';
import type { EventInput, ItemKind, Project } from '@octo/shared';
import { ArrowUp, Link2, ListChecks, StickyNote } from 'lucide-react';
import { useEvents } from '../lib/useEvents';
import { newId } from '../lib/uuid';

interface ComposerProps {
  projectId: string | null;
  projects: Project[];
}

const kinds: { value: ItemKind; label: string; icon: typeof ListChecks }[] = [
  { value: 'task', label: 'Task', icon: ListChecks },
  { value: 'note', label: 'Note', icon: StickyNote },
  { value: 'link', label: 'Link', icon: Link2 },
];

export function Composer({ projectId, projects }: ComposerProps) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<ItemKind>('task');
  const events = useEvents();

  function parse() {
    let target = projectId;
    const tags: string[] = [];
    const words: string[] = [];

    for (const token of text.trim().split(/\s+/)) {
      if (token.startsWith('!') && token.length > 1) {
        const needle = token.slice(1).toLowerCase();
        const match = projects.find(
          (project) =>
            project.slug === needle || project.name.toLowerCase().startsWith(needle),
        );
        if (match) {
          target = match.id;
          continue;
        }
      }
      if (token.startsWith('#') && token.length > 1) {
        tags.push(token.slice(1).replace(/[^\w-]/g, ''));
        continue;
      }
      words.push(token);
    }

    const title = words.join(' ').trim();
    const isLink = /^https?:\/\//i.test(title);
    return { target, tags, title, finalKind: isLink ? 'link' : kind };
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const { target, tags, title, finalKind } = parse();
    if (!title) return;

    const input: EventInput = {
      type: 'item.add',
      projectId: target,
      payload: {
        itemId: newId(),
        kind: finalKind,
        title,
        tags,
        body: finalKind === 'note' ? title : null,
        url: finalKind === 'link' ? title : null,
      },
    };

    events.mutate(input);
    setText('');
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (text) setText('');
    else event.currentTarget.blur();
  }

  return (
    <form className="composer" onSubmit={submit}>
      <div className="composer-kind" role="group" aria-label="Entry type">
        {kinds.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            className={`kind-button${kind === value ? ' selected' : ''}`}
            onClick={() => setKind(value)}
            aria-pressed={kind === value}
            aria-label={label}
            title={label}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="composer-field">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          data-composer-input
          placeholder="What needs doing? Use #tag or !project"
          aria-label="New entry"
        />
        <button type="submit" className="send-button" disabled={!text.trim()} aria-label="Add entry">
          <ArrowUp size={18} strokeWidth={2.4} />
        </button>
      </div>
      <p className="composer-hint">
        Enter to add · <code>#tag</code> to label · <code>!project</code> to route elsewhere
      </p>
    </form>
  );
}
