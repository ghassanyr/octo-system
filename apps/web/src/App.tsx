import { useEffect, useState } from 'react';
import { healthResponseSchema, type HealthResponse } from '@octo/shared';

type Status =
  | { state: 'loading' }
  | { state: 'ready'; value: HealthResponse }
  | { state: 'error'; message: string };

export function App() {
  const [status, setStatus] = useState<Status>({ state: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/health', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Request failed: ${response.status}`);
        return healthResponseSchema.parse(await response.json());
      })
      .then((value) => setStatus({ state: 'ready', value }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setStatus({
          state: 'error',
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      });

    return () => controller.abort();
  }, []);

  return (
    <main className="shell">
      <h1>Octo</h1>
      <p className="muted">Project log — scaffold ready.</p>
      <div className="status" role="status">
        {status.state === 'loading' && <span>Checking server…</span>}
        {status.state === 'ready' && (
          <span>Server OK · uptime {status.value.uptime.toFixed(1)}s</span>
        )}
        {status.state === 'error' && <span>Server unavailable: {status.message}</span>}
      </div>
    </main>
  );
}
