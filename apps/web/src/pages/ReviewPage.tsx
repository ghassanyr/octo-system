import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import type { Item } from '@octo/shared';
import { api } from '../lib/api';
import { keys } from '../lib/queries';
import { useEvents } from '../lib/useEvents';
import { relativeTime, weekLabel } from '../lib/time';

function groupByWeek(entries: { title: string; completedAt: string }[]) {
  const groups = new Map<string, string[]>();
  for (const entry of entries) {
    const week = weekLabel(entry.completedAt);
    groups.set(week, [...(groups.get(week) ?? []), entry.title]);
  }
  return [...groups.entries()];
}

export function ReviewPage() {
  const digest = useQuery({ queryKey: keys.digest, queryFn: api.digest });
  const stale = useQuery({ queryKey: keys.stale, queryFn: api.stale });
  const events = useEvents();

  function finish(item: Item) {
    events.mutate({
      type: 'item.status',
      projectId: item.projectId,
      payload: {
        itemId: item.id,
        status: 'done',
        title: item.title,
        previousStatus: item.status,
      },
    });
  }

  const weeks = groupByWeek(digest.data ?? []);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Looking back</p>
          <h1>Review</h1>
          <p className="page-subtitle">What moved this week, and what has gone quiet.</p>
        </div>
      </header>

      <div className="review-grid">
        <section className="panel">
          <h2>Finished lately</h2>
          {weeks.length === 0 && <p className="panel-empty">Nothing marked done yet.</p>}
          {weeks.map(([week, titles]) => (
            <div key={week} className="digest-week">
              <h3>Week of {week}</h3>
              <ul>
                {titles.map((title, index) => (
                  <li key={`${week}-${index}`}>
                    <Check size={14} />
                    {title}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="panel">
          <h2>Stale entries</h2>
          <p className="panel-hint">Untouched for more than 14 days.</p>
          {stale.data?.length === 0 && <p className="panel-empty">Nothing has gone quiet.</p>}
          <ul className="stale-list">
            {stale.data?.map((item) => (
              <li key={item.id}>
                <div>
                  <span className="row-title">{item.title}</span>
                  <time>{relativeTime(item.updatedAt)}</time>
                </div>
                <button type="button" className="quiet-button" onClick={() => finish(item)}>
                  <Check size={14} />
                  Done
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
