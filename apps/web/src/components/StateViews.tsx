import { AlertCircle, RotateCcw } from 'lucide-react';

interface ErrorStateProps {
  error?: unknown;
  title?: string | undefined;
  hint?: string | undefined;
  onRetry?: (() => void) | undefined;
}

export function ErrorState({
  error,
  title = 'Something went wrong',
  hint,
  onRetry,
}: ErrorStateProps) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'The request did not finish. Please try again.';

  return (
    <div className="error-state" role="alert">
      <span className="error-icon">
        <AlertCircle size={18} />
      </span>
      <h2>{title}</h2>
      <p>{hint ?? message}</p>
      {onRetry && (
        <button type="button" className="quiet-button" onClick={onRetry}>
          <RotateCcw size={14} />
          Try again
        </button>
      )}
    </div>
  );
}
