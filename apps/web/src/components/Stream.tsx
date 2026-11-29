import type { Item, Project } from '@octo/shared';
import { ItemRow } from './ItemRow';

interface StreamProps {
  items: Item[] | undefined;
  projects: Project[];
  isLoading: boolean;
  emptyTitle: string;
  emptyHint: string;
}

export function Stream({ items, projects, isLoading, emptyTitle, emptyHint }: StreamProps) {
  if (isLoading) {
    return (
      <ul className="stream" aria-busy="true">
        {[0, 1, 2, 3].map((index) => (
          <li key={index} className="skeleton skeleton-row" />
        ))}
      </ul>
    );
  }

  if (!items || items.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-mark">✳</div>
        <h2>{emptyTitle}</h2>
        <p>{emptyHint}</p>
      </div>
    );
  }

  return (
    <ul className="stream">
      {items.map((item, index) => (
        <ItemRow key={item.id} item={item} projects={projects} index={index} />
      ))}
    </ul>
  );
}
