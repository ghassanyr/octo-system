import { useEffect } from 'react';
import { isNativeMobile } from './capacitor';

export function useCapacitorInit(): void {
  useEffect(() => {
    if (!isNativeMobile()) return;

    void (async () => {
      try {
        const { StatusBar, Style } = await import('@capacitor/status-bar');
        await StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
        await StatusBar.setStyle({ style: Style.Dark });
        await StatusBar.setBackgroundColor({ color: '#221526' }).catch(() => {});
      } catch {
        // ignore
      }
      try {
        const { SplashScreen } = await import('@capacitor/splash-screen');
        await SplashScreen.hide().catch(() => {});
      } catch {
        // ignore
      }
    })();
  }, []);
}
