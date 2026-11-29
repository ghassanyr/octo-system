import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CalendarCheck2, Inbox, Layers3, Plus } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { keys } from '../lib/queries';

export function Layout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const projects = useQuery({ queryKey: keys.projects, queryFn: api.projects });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const create = useMutation({
    mutationFn: (projectName: string) => api.createProject(projectName),
    onSuccess: async (project) => {
      setName('');
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: keys.projects });
      navigate(`/p/${project.id}`);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) create.mutate(name.trim());
  }

  const active = projects.data?.filter((project) => project.status === 'active') ?? [];
  const archived = projects.data?.filter((project) => project.status === 'archived') ?? [];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Layers3 size={18} strokeWidth={2.2} />
          </span>
          <span>Octo</span>
          <span className="brand-sub">project log</span>
        </div>

        <nav className="nav">
          <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            <Inbox size={17} />
            <span>Inbox</span>
          </NavLink>
          <NavLink to="/review" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            <CalendarCheck2 size={17} />
            <span>Review</span>
          </NavLink>
          <NavLink
            to="/archived"
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            <Archive size={17} />
            <span>Archived</span>
            {archived.length > 0 && <span className="nav-count">{archived.length}</span>}
          </NavLink>
        </nav>

        <div className="sidebar-section">
          <div className="section-heading">
            <span>Projects</span>
            <button
              type="button"
              className="icon-button"
              aria-label="New project"
              onClick={() => setCreating((open) => !open)}
            >
              <Plus size={16} />
            </button>
          </div>

          {creating && (
            <form className="new-project" onSubmit={submit}>
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setCreating(false);
                }}
                placeholder="Project name"
                aria-label="Project name"
              />
              <button type="submit" disabled={create.isPending || !name.trim()}>
                Add
              </button>
            </form>
          )}

          <div className="project-list">
            {projects.isPending && <div className="skeleton nav-skeleton" />}
            {active.map((project) => (
              <NavLink
                key={project.id}
                to={`/p/${project.id}`}
                className={({ isActive }) => `nav-link project-link${isActive ? ' active' : ''}`}
              >
                <span className="project-dot" />
                <span className="truncate">{project.name}</span>
              </NavLink>
            ))}
            {!projects.isPending && active.length === 0 && (
              <p className="sidebar-hint">No projects yet. Add one above.</p>
            )}
          </div>
        </div>

        <div className="sidebar-footer">Local-first. Your data stays yours.</div>
      </aside>

      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
