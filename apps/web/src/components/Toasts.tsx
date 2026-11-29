import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, Check, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastInput {
  title: string;
  detail?: string | undefined;
  tone?: ToastTone | undefined;
}

interface ToastRecord extends Required<Pick<ToastInput, 'title' | 'tone'>> {
  id: string;
  detail?: string | undefined;
  leaving?: boolean | undefined;
}

interface ToastContextValue {
  toasts: ToastRecord[];
  push: (toast: ToastInput) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const TOAST_LIMIT = 3;
const TOAST_DURATION = 3200;
const EXIT_DURATION = 180;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const timers = useRef(new Map<string, number>());
  const nextId = useRef(0);

  const dismiss = useCallback((id: string) => {
    const existing = timers.current.get(id);
    if (existing) window.clearTimeout(existing);

    setToasts((current) =>
      current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)),
    );

    const removeTimer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
      timers.current.delete(id);
    }, EXIT_DURATION);
    timers.current.set(id, removeTimer);
  }, []);

  const push = useCallback(
    (toast: ToastInput) => {
      const id = `toast-${nextId.current++}`;
      setToasts((current) => [
        ...current.slice(-(TOAST_LIMIT - 1)),
        { ...toast, tone: toast.tone ?? 'success', id },
      ]);
      timers.current.set(
        id,
        window.setTimeout(() => dismiss(id), TOAST_DURATION),
      );
    },
    [dismiss],
  );

  useEffect(
    () => () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
    },
    [],
  );

  const value = useMemo(() => ({ toasts, push, dismiss }), [toasts, push, dismiss]);

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}

export function ToastViewport() {
  const { dismiss, toasts } = useToast();

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = toast.tone === 'error' ? AlertCircle : toast.tone === 'info' ? Info : Check;
        return (
          <div
            key={toast.id}
            className={`toast toast-${toast.tone}${toast.leaving ? ' is-leaving' : ''}`}
          >
            <span className="toast-icon">
              <Icon size={15} />
            </span>
            <div className="toast-copy">
              <strong>{toast.title}</strong>
              {toast.detail && <span>{toast.detail}</span>}
            </div>
            <button
              type="button"
              className="toast-dismiss"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
