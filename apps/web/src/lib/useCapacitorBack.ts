import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { isNativeMobile } from './capacitor';

export function useCapacitorBack(): void {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!isNativeMobile()) return;

    let cleanup: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      try {
        const { App } = await import('@capacitor/app');
        const handler = await App.addListener('backButton', ({ canGoBack }) => {
          // Try to close overlays by dispatching Escape (components may listen)
          const hasModal = document.querySelector('[role="dialog"], .modal, .sheet, .menu, .overlay');
          if (hasModal) {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            return;
          }
          if (window.history.length > 1 || location.pathname !== '/') {
            navigate(-1);
          } else {
            void App.exitApp();
          }
        });
        if (cancelled) {
          handler.remove();
          return;
        }
        cleanup = () => handler.remove();
      } catch {
        // ignore
      }
    })();

    return () => {
      cancelled = true;
      if (cleanup) cleanup();
    };
  }, [location.pathname, navigate]);
}
