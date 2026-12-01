import { Capacitor } from '@capacitor/core';

export function isNativeMobile(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function hapticLight(): Promise<void> {
  if (!isNativeMobile()) return;
  try {
    const mod = await import('@capacitor/haptics');
    await mod.Haptics.impact({ style: mod.ImpactStyle.Light });
  } catch {
    // ignore if plugin unavailable
  }
}

export async function hapticMedium(): Promise<void> {
  if (!isNativeMobile()) return;
  try {
    const mod = await import('@capacitor/haptics');
    await mod.Haptics.impact({ style: mod.ImpactStyle.Medium });
  } catch {
    // ignore if plugin unavailable
  }
}
