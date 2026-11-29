import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { keys } from '../lib/queries';

export function ArchivedPage() {
  const projects = useQuery({ queryKey: keys.projects, queryFn: api.projects });
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: (id: string) => api.restoreProject(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.projects });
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
        {archived.length === 0 && <p className="panel-empty">No archived projects yet.</p>}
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
              >
                <RotateCcw size={14} />
                Restore
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
