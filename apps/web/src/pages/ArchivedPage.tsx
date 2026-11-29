import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState } from '../components/StateViews';
import { useToast } from '../components/Toasts';
import { api } from '../lib/api';
import { keys } from '../lib/queries';

export function ArchivedPage() {
  const projects = useQuery({ queryKey: keys.projects, queryFn: api.projects });
  const queryClient = useQueryClient();
  const toast = useToast();
  const restore = useMutation({
    mutationFn: (id: string) => api.restoreProject(id),
    onSuccess: async (project) => {
      toast.push({ title: `${project.name} restored` });
      await queryClient.invalidateQueries({ queryKey: keys.projects });
    },
    onError: (error) => {
      toast.push({
        title: 'Could not restore project',
        detail: error instanceof Error ? error.message : undefined,
        tone: 'error',
      });
    },
  });

  const archived = projects.data?.filter((project) => project.status === 'archived') ?? [];

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Out of the way, not gone</p>
          <h1>Archived</h1>
          <p className="page-subtitle">Finished projects keep their full history.</p>
        </div>
      </header>

      <div className="panel">
        {projects.isError && (
          <ErrorState
            title="Could not load projects"
            error={projects.error}
            onRetry={() => void projects.refetch()}
          />
        )}
        {!projects.isPending && !projects.isError && archived.length === 0 && (
          <p className="panel-empty">No archived projects yet.</p>
        )}
        <ul className="archive-list">
          {archived.map((project) => (
            <li key={project.id}>
              <Link to={`/p/${project.id}`} className="row-title">
                <span className="project-dot archived" />
                {project.name}
              </Link>
              <button
                type="button"
                className="quiet-button"
                onClick={() => restore.mutate(project.id)}
                disabled={restore.isPending}
              >
                <RotateCcw size={14} />
                {restore.isPending ? 'Restoring…' : 'Restore'}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
