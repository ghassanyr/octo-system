import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CalendarCheck2, Download, FolderClosed, Inbox, Plus, Upload, X } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import type { Project } from '@octo/shared';
import { api } from '../lib/api';
import { keys } from '../lib/queries';
import { useShortcuts } from '../lib/useShortcuts';
import { useCapacitorBack } from '../lib/useCapacitorBack';
import { useCapacitorInit } from '../lib/useCapacitorInit';
import { ProjectNavList } from './ProjectNav';
import { useToast } from './Toasts';

export function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const toast = useToast();
  useShortcuts();
  useCapacitorInit();
  useCapacitorBack();

  const projects = useQuery({ queryKey: keys.projects, queryFn: api.projects });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);

  useEffect(() => {
    setSheetOpen(false);
  }, [location.pathname]);

  const create = useMutation({
    mutationFn: (projectName: string) => api.createProject(projectName),
    onSuccess: async (project) => {
      toast.push({ title: `${project.name} created` });
      setName('');
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: keys.projects });
      navigate(`/p/${project.id}`);
    },
    onError: (error) => {
      toast.push({
        title: 'Could not create project',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  const reorder = useMutation({
    mutationFn: (projectIds: string[]) => api.reorderProjects(projectIds),
    onMutate: async (projectIds) => {
      await queryClient.cancelQueries({ queryKey: keys.projects });
      const previous = queryClient.getQueryData<Project[]>(keys.projects);
      if (previous) {
        const byId = new Map(previous.map((project) => [project.id, project]));
        const ordered = projectIds.flatMap((id) => {
          const project = byId.get(id);
          return project ? [project] : [];
        });
        const seen = new Set(ordered.map((project) => project.id));
        queryClient.setQueryData(keys.projects, [
          ...ordered,
          ...previous.filter((project) => !seen.has(project.id)),
        ]);
      }
      return { previous };
    },
    onSuccess: (orderedProjects) => {
      queryClient.setQueryData(keys.projects, orderedProjects);
    },
    onError: (error, _projectIds, context) => {
      if (context?.previous) queryClient.setQueryData(keys.projects, context.previous);
      toast.push({
        title: 'Could not save project order',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  const currentProjectId = location.pathname.match(/^\/p\/([^/]+)/)?.[1] ?? null;

  const renameProject = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.renameProject(id, name),
    onMutate: async ({ id, name }) => {
      await queryClient.cancelQueries({ queryKey: keys.projects });
      const previous = queryClient.getQueryData<Project[]>(keys.projects);
      queryClient.setQueryData<Project[]>(keys.projects, (list) =>
        list?.map((project) => (project.id === id ? { ...project, name } : project)),
      );
      return { previous };
    },
    onSuccess: (updated) => {
      toast.push({ title: `${updated.name} saved` });
      queryClient.setQueryData<Project[]>(keys.projects, (list) =>
        list?.map((project) => (project.id === updated.id ? updated : project)),
      );
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(keys.projects, context.previous);
      toast.push({
        title: 'Could not rename project',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  const archiveProject = useMutation({
    mutationFn: (id: string) => api.archiveProject(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: keys.projects });
      if (currentProjectId === id) navigate('/');
      const previous = queryClient.getQueryData<Project[]>(keys.projects);
      queryClient.setQueryData<Project[]>(keys.projects, (list) =>
        list?.map((project) =>
          project.id === id ? { ...project, status: 'archived' as const } : project,
        ),
      );
      return { previous };
    },
    onSuccess: (archived) => {
      toast.push({ title: `${archived.name} archived` });
      if (currentProjectId === archived.id) navigate('/');
      void queryClient.invalidateQueries({ queryKey: keys.projects });
    },
    onError: (error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(keys.projects, context.previous);
      toast.push({
        title: 'Could not archive project',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  const deleteProject = useMutation({
    mutationFn: (id: string) => api.deleteProject(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: keys.projects });
      if (currentProjectId === id) navigate('/');
      const previous = queryClient.getQueryData<Project[]>(keys.projects);
      queryClient.setQueryData<Project[]>(keys.projects, (list) =>
        list?.filter((project) => project.id !== id),
      );
      return { previous };
    },
    onSuccess: (deleted) => {
      toast.push({ title: `${deleted.name} deleted` });
      if (currentProjectId === deleted.id) navigate('/');
      void queryClient.invalidateQueries({ queryKey: keys.projects });
    },
    onError: (error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(keys.projects, context.previous);
      toast.push({
        title: 'Could not delete project',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  async function handleExportBackup() {
    if (!api.exportSnapshotJson) return;
    setBackupBusy(true);
    try {
      const json = await api.exportSnapshotJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `octo-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.push({ title: 'Backup exported' });
    } catch (error) {
      toast.push({
        title: 'Export failed',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleImportBackup(file: File | null) {
    if (!file || !api.importSnapshot) return;
    if (!window.confirm('Importing will replace all current local data. Continue?')) return;
    setBackupBusy(true);
    try {
      const text = await file.text();
      await api.importSnapshot(text);
      await queryClient.invalidateQueries();
      toast.push({ title: 'Backup imported' });
    } catch (error) {
      toast.push({
        title: 'Import failed',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    } finally {
      setBackupBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) create.mutate(name.trim());
  }

  function focusCapture() {
    const input = document.querySelector<HTMLInputElement>('[data-composer-input]');
    if (input) {
      input.focus();
      input.select();
      return;
    }
    navigate('/');
    window.setTimeout(() => {
      const next = document.querySelector<HTMLInputElement>('[data-composer-input]');
      next?.focus();
      next?.select();
    }, 80);
  }

  function reorderProjects(nextActiveIds: string[]) {
    const all = projects.data;
    if (!all) return;

    let cursor = 0;
    const nextIds = all.map((project) =>
      project.status === 'active' ? (nextActiveIds[cursor++] ?? project.id) : project.id,
    );
    if (cursor !== nextActiveIds.length) return;
    reorder.mutate(nextIds);
  }

  const active = projects.data?.filter((project) => project.status === 'active') ?? [];
  const archived = projects.data?.filter((project) => project.status === 'archived') ?? [];

  function renderProjectPanel(onNavigate?: () => void) {
    return (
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
              {create.isPending ? 'Adding…' : 'Add'}
            </button>
          </form>
        )}

        <div className="project-list">
          {projects.isPending && <div className="skeleton nav-skeleton" />}
          {projects.isError && (
            <button
              type="button"
              className="sidebar-error"
              onClick={() => void projects.refetch()}
            >
              Projects unavailable · retry
            </button>
          )}
          {active.length > 0 && (
            <ProjectNavList
              projects={active}
              onNavigate={onNavigate}
              onReorder={reorderProjects}
              onRename={(id, nextName) => renameProject.mutate({ id, name: nextName })}
              onArchive={(id) => archiveProject.mutate(id)}
              onDelete={(id) => deleteProject.mutate(id)}
              disabled={reorder.isPending}
            />
          )}
          {!projects.isPending && !projects.isError && active.length === 0 && (
            <p className="sidebar-hint">No projects yet. Add one above.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="mobile-header">
        <img className="brand-logo" src="/logo.png" alt="" />
        <span>Octo System</span>
        <button
          type="button"
          className="mobile-menu"
          onClick={() => setSheetOpen(true)}
          aria-label="Open projects"
          aria-expanded={sheetOpen}
        >
          <FolderClosed size={19} />
        </button>
      </header>

      <aside className="sidebar">
        <div className="brand">
          <img className="brand-logo" src="/logo.png" alt="" />
          <span>Octo System</span>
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

        {renderProjectPanel()}

        {api.exportSnapshotJson && (
          <div className="sidebar-section backup-section">
            <div className="section-heading">
              <span>Backup</span>
            </div>
            <div className="backup-actions">
              <button
                type="button"
                className="sidebar-link"
                onClick={() => void handleExportBackup()}
                disabled={backupBusy}
              >
                <Download size={15} />
                <span>Export JSON</span>
              </button>
              <label className={`sidebar-link${backupBusy ? ' is-disabled' : ''}`}>
                <Upload size={15} />
                <span>Import JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  disabled={backupBusy}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = '';
                    void handleImportBackup(f);
                  }}
                />
              </label>
            </div>
          </div>
        )}

        <div className="sidebar-footer">
          <button type="button" className="footer-capture" onClick={focusCapture}>
            <kbd>/</kbd> <span>capture</span>
          </button>
          <span>
            <kbd>g</kbd> <kbd>i</kbd> inbox · <kbd>g</kbd> <kbd>r</kbd> review
          </span>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>

      {sheetOpen && (
        <div className="mobile-sheet-layer">
          <button
            type="button"
            className="mobile-sheet-backdrop"
            aria-label="Close projects"
            onClick={() => setSheetOpen(false)}
          />
          <div className="mobile-sheet" role="dialog" aria-modal="true" aria-label="Projects">
            <div className="mobile-sheet-head">
              <span>Projects</span>
              <button
                type="button"
                className="icon-button"
                aria-label="Close projects"
                onClick={() => setSheetOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="mobile-sheet-body">{renderProjectPanel(() => setSheetOpen(false))}</div>
          </div>
        </div>
      )}

      <nav className="mobile-nav" aria-label="Primary">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `mobile-nav-link${isActive ? ' active' : ''}`}
        >
          <Inbox size={19} />
          <span>Inbox</span>
        </NavLink>
        <button
          type="button"
          className={`mobile-nav-link${sheetOpen ? ' active' : ''}`}
          onClick={() => setSheetOpen(true)}
          aria-expanded={sheetOpen}
        >
          <FolderClosed size={19} />
          <span>Projects</span>
        </button>
        <NavLink
          to="/review"
          className={({ isActive }) => `mobile-nav-link${isActive ? ' active' : ''}`}
        >
          <CalendarCheck2 size={19} />
          <span>Review</span>
        </NavLink>
        <NavLink
          to="/archived"
          className={({ isActive }) => `mobile-nav-link${isActive ? ' active' : ''}`}
        >
          <Archive size={19} />
          <span>Archived</span>
          {archived.length > 0 && <span className="mobile-nav-count">{archived.length}</span>}
        </NavLink>
      </nav>
    </div>
  );
}
