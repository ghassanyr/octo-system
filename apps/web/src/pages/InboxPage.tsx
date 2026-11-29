import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { Composer } from '../components/Composer';
import { Stream } from '../components/Stream';
import { api } from '../lib/api';
import { keys } from '../lib/queries';

export function InboxPage() {
  const [search, setSearch] = useState('');
  const projects = useQuery({ queryKey: keys.projects, queryFn: api.projects });
  const inbox = useQuery({ queryKey: keys.inbox, queryFn: api.inbox });
  const results = useQuery({
    queryKey: ['search', search],
    queryFn: () => api.search(search),
    enabled: search.trim().length > 0,
  });

  const searching = search.trim().length > 0;
  const items = searching ? results.data : inbox.data;
  const isLoading = searching ? results.isPending : inbox.isPending;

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
          <h2>{searching ? 'Search results' : 'Recent entries'}</h2>
          <span>{items?.length ?? 0} entries</span>
        </div>
        <Stream
          items={items}
          projects={projects.data ?? []}
          isLoading={isLoading}
          emptyTitle={searching ? 'Nothing found' : 'Inbox zero'}
          emptyHint={
            searching ? 'Try a different word or clear the search.' : 'Add a thought above to get started.'
          }
        />
      </section>
    </div>
  );
}
