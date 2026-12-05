import { Capacitor } from '@capacitor/core';

const DEFAULT_NATIVE_API_BASE = 'https://ais-pre-vrl2goso76bmwqbdywudzx-788572620354.us-west2.run.app';

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (envBase) {
    return `${envBase}${normalized}`;
  }
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    return `${DEFAULT_NATIVE_API_BASE}${normalized}`;
  }
  return normalized;
}

export function isNativeAndroidApp(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform();
}
