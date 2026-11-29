import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Archive, Check, Clock3 } from 'lucide-react';
import type { Item } from '@octo/shared';
import { ErrorState } from '../components/StateViews';
import { api, type DigestEntry } from '../lib/api';
import { keys } from '../lib/queries';
import { relativeTime, weekLabel, weekOptions } from '../lib/time';
import { useEvents } from '../lib/useEvents';

function groupByWeek(entries: DigestEntry[]) {
  const groups = new Map<string, DigestEntry[]>();
  for (const entry of entries) {
    const week = weekLabel(entry.completedAt);
    groups.set(week, [...(groups.get(week) ?? []), entry]);
  }
  return [...groups.entries()];
}

export function ReviewPage() {
  const weeks = useMemo(() => weekOptions(8), []);
  const [weekIndex, setWeekIndex] = useState(0);
  const selected = weeks[weekIndex]!;
  const digest = useQuery({
    queryKey: keys.digestRange(selected.from, selected.to),
    queryFn: () => api.digest(selected),
  });
  const stale = useQuery({ queryKey: keys.stale, queryFn: () => api.stale() });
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

  function snooze(item: Item) {
    events.mutate({
      type: 'item.snooze',
      projectId: item.projectId,
      payload: {
        itemId: item.id,
        at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
        previousUpdatedAt: item.updatedAt,
      },
    });
  }

  function archive(item: Item) {
    events.mutate({
      type: 'item.delete',
      projectId: item.projectId,
      payload: { itemId: item.id },
    });
  }

  const groups = groupByWeek(digest.data ?? []);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Looking back</p>
          <h1>Review</h1>
          <p className="page-subtitle">What moved this week, and what has gone quiet.</p>
        </div>
        <label className="week-select">
          <span>Week</span>
          <select
            value={weekIndex}
            onChange={(event) => setWeekIndex(Number(event.target.value))}
            aria-label="Digest week"
          >
            {weeks.map((week, index) => (
              <option key={week.from} value={index}>
                {index === 0 ? 'This week' : index === 1 ? 'Last week' : `Week of ${week.label}`}
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className="review-grid">
        <section className="panel">
          <h2>Finished · week of {selected.label}</h2>
          {digest.isPending && (
            <div className="skeleton-list">
              <div className="skeleton skeleton-row" />
              <div className="skeleton skeleton-row" />
            </div>
          )}
          {digest.isError && (
            <ErrorState
              title="Could not load digest"
              error={digest.error}
              onRetry={() => void digest.refetch()}
            />
          )}
          {!digest.isPending && !digest.isError && groups.length === 0 && (
            <p className="panel-empty">Nothing was marked done in that week.</p>
          )}
          {groups.map(([week, entries]) => (
            <div key={week} className="digest-week">
              <h3>Week of {week}</h3>
              <ul>
                {entries.map((entry) => (
                  <li key={entry.itemId}>
                    <Check size={14} />
                    <div>
                      <span className="row-title">{entry.title}</span>
                      <time dateTime={entry.completedAt}>
                        {new Date(entry.completedAt).toLocaleString()}
                      </time>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="panel">
          <h2>Stale entries</h2>
          <p className="panel-hint">Untouched for more than 14 days.</p>
          {stale.isPending && (
            <div className="skeleton-list">
              <div className="skeleton skeleton-row" />
              <div className="skeleton skeleton-row" />
            </div>
          )}
          {stale.isError && (
            <ErrorState
              title="Could not load stale entries"
              error={stale.error}
              onRetry={() => void stale.refetch()}
            />
          )}
          {!stale.isPending && !stale.isError && stale.data?.length === 0 && (
            <p className="panel-empty">Nothing has gone quiet.</p>
          )}
          <ul className="stale-list">
            {stale.data?.map((item) => (
              <li key={item.id}>
                <div>
                  <span className="row-title">{item.title}</span>
                  <time dateTime={item.updatedAt}>{relativeTime(item.updatedAt)}</time>
                </div>
                <div className="stale-actions">
                  <button
                    type="button"
                    className="icon-button ghost"
                    onClick={() => finish(item)}
                    disabled={events.isPending}
                    aria-label={`Mark ${item.title} done`}
                    title="Mark done"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-button ghost"
                    onClick={() => snooze(item)}
                    disabled={events.isPending}
                    aria-label={`Snooze ${item.title} for 14 days`}
                    title="Snooze 14 days"
                  >
                    <Clock3 size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-button ghost"
                    onClick={() => archive(item)}
                    disabled={events.isPending}
                    aria-label={`Archive ${item.title}`}
                    title="Archive"
                  >
                    <Archive size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
