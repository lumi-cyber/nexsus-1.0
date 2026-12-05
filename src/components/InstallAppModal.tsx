import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderGit2,
  Laptop,
  Package,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { NexusLogo } from './NexusLogo';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isMobile: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isMac: boolean;
  onInstallPWA: () => Promise<boolean>;
}

type TargetDeviceTab = 'mobile' | 'desktop';

const GITHUB_REPO_STORAGE_KEY = 'nexus_github_repo_v1';

function normalizeRepoSlug(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/github\.com\/([^/\s]+\/[^/\s#?]+)/i);
  const slug = match ? match[1] : trimmed;
  return slug.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
}

export function InstallAppModal({
  isOpen,
  onClose,
  isInstallable,
  isInstalled,
  isMobile,
  isIOS,
  isAndroid,
  isMac,
  onInstallPWA,
}: InstallAppModalProps) {
  const [deviceTab, setDeviceTab] = useState<TargetDeviceTab>(isMobile ? 'mobile' : 'desktop');
  const [installing, setInstalling] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [repoInput, setRepoInput] = useState<string>(() => {
    const envRepo = (import.meta.env.VITE_GITHUB_REPO as string | undefined)?.trim();
    if (envRepo) return normalizeRepoSlug(envRepo);
    if (typeof window !== 'undefined') {
      try {
        return window.localStorage.getItem(GITHUB_REPO_STORAGE_KEY) || '';
      } catch {
        return '';
      }
    }
    return '';
  });

  useEffect(() => {
    if (isOpen) {
      setDeviceTab(isMobile ? 'mobile' : 'desktop');
      setCopiedUrl(false);
    }
  }, [isOpen, isMobile]);

  useEffect(() => {
    const slug = normalizeRepoSlug(repoInput);
    if (typeof window !== 'undefined') {
      try {
        if (slug) {
          window.localStorage.setItem(GITHUB_REPO_STORAGE_KEY, slug);
        } else {
          window.localStorage.removeItem(GITHUB_REPO_STORAGE_KEY);
        }
      } catch {
        // Ignore storage errors
      }
    }
  }, [repoInput]);

  if (!isOpen) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const cleanRepo = normalizeRepoSlug(repoInput);
  const isValidRepo = /^[^/\s]+\/[^/\s]+$/.test(cleanRepo);
  const apkDownloadUrl = isValidRepo
    ? `https://github.com/${cleanRepo}/releases/latest/download/Nexus.apk`
    : '';
  const releasesPageUrl = isValidRepo
    ? `https://github.com/${cleanRepo}/releases/latest`
    : '';

  const handleDirectInstall = async () => {
    setInstalling(true);
    try {
      const ok = await onInstallPWA();
      if (ok) {
        onClose();
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2400);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const detectedLabel = isIOS
    ? 'Detectamos iPhone / iPad'
    : isAndroid
    ? 'Detectamos Android'
    : isMac
    ? 'Detectamos Mac'
    : isMobile
    ? 'Detectamos dispositivo móvil'
    : 'Detectamos computadora de escritorio';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl max-h-[90dvh] flex flex-col glass-panel rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200/70 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <NexusLogo className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <h2
                id="install-modal-title"
                className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate"
              >
                Descargar aplicación Nexus
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {detectedLabel} · APK Android y app de escritorio
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-white/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
          {/* Target Device Switcher: Celular vs Computadora */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl glass-surface-subtle">
            <button
              type="button"
              onClick={() => setDeviceTab('mobile')}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                deviceTab === 'mobile'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
              }`}
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Celular (.APK / iOS)</span>
            </button>

            <button
              type="button"
              onClick={() => setDeviceTab('desktop')}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                deviceTab === 'desktop'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
              }`}
            >
              <Laptop className="w-4 h-4 shrink-0" />
              <span>Computadora</span>
            </button>
          </div>

          {/* Mobile Phone Tab */}
          {deviceTab === 'mobile' && (
            <div className="space-y-3.5">
              {/* Real GitHub APK Download Card */}
              <div className="p-4 rounded-2xl glass-panel-active space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Package className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Archivo Android (.APK) vía GitHub Releases
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        El proyecto ya incluye Capacitor Android y flujo automático en GitHub Actions para generar <code className="font-mono">Nexus.apk</code> instalable sin Chrome.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="nexus-github-repo"
                    className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    Tu repositorio de GitHub (<span className="font-mono">usuario/repositorio</span>)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1 min-w-0">
                      <FolderGit2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="nexus-github-repo"
                        type="text"
                        value={repoInput}
                        onChange={(e) => setRepoInput(e.target.value)}
                        placeholder="ej. davidmorales/nexus-app"
                        className="w-full pl-9 pr-3 py-2 min-h-[40px] text-xs font-mono rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/85 dark:bg-slate-900/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    {isValidRepo ? (
                      <a
                        href={apkDownloadUrl}
                        download="Nexus.apk"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="w-4 h-4" />
                        <span>Descargar Nexus.apk</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center justify-center px-3 py-2 min-h-[40px] text-xs text-slate-500 dark:text-slate-400 glass-surface-subtle rounded-xl whitespace-nowrap shrink-0">
                        Ingresa usuario/repo
                      </span>
                    )}
                  </div>
                </div>

                {isValidRepo && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                    <span className="truncate font-mono">{apkDownloadUrl}</span>
                    <a
                      href={releasesPageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>Ver Releases</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-1 list-decimal list-inside pt-1 border-t border-slate-200/70 dark:border-white/10">
                  <li>
                    Exporta o sube este proyecto a tu repositorio en GitHub.
                  </li>
                  <li>
                    En GitHub, entra a <strong>Actions → Build Android APK</strong> (se ejecuta automáticamente al subir código).
                  </li>
                  <li>
                    Al terminar, descarga <strong>Nexus.apk</strong> desde <strong>Releases</strong> o usando el botón de arriba.
                  </li>
                </ol>
              </div>

              {/* Direct Web/PWA Fallback on Mobile */}
              {!isInstalled && isInstallable && (
                <div className="p-4 rounded-2xl glass-surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Instalación instantánea en navegador
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Si prefieres no esperar al compilado, instálala ahora mismo en tu pantalla de inicio.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDirectInstall()}
                    disabled={installing}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-slate-900 dark:bg-white dark:text-slate-900 rounded-xl whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{installing ? 'Instalando...' : 'Instalar directo'}</span>
                  </button>
                </div>
              )}

              <div className="p-4 rounded-2xl glass-surface-subtle space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  iPhone y iPad (Safari)
                </h3>
                <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
                  <li>
                    Abre esta página en <strong>Safari</strong>.
                  </li>
                  <li className="inline-flex flex-wrap items-center gap-1">
                    <span>Toca</span>
                    <strong className="inline-flex items-center gap-1">
                      <Share2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      Compartir
                    </strong>
                    <span>y luego <strong>“Añadir a pantalla de inicio”</strong>.</span>
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* Desktop Computer Tab */}
          {deviceTab === 'desktop' && (
            <div className="space-y-3">
              {!isInstalled && isInstallable && (
                <div className="p-4 rounded-2xl glass-panel-active flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Instalar app de escritorio ahora
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Abre Nexus en su propia ventana independiente sin barra de navegador.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDirectInstall()}
                    disabled={installing}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    <span>{installing ? 'Instalando...' : 'Instalar ahora'}</span>
                  </button>
                </div>
              )}

              <div className="p-4 rounded-2xl glass-surface-subtle space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Windows, Mac y Linux (Chrome, Edge o Brave)
                </h3>
                <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
                  <li>
                    Haz clic en el icono de <strong>Instalar</strong> en la barra de direcciones o abre el menú <strong>⋮</strong> → <strong>Instalar Nexus</strong>.
                  </li>
                  <li>
                    Se instalará con acceso directo en el escritorio y funcionará también sin conexión.
                  </li>
                </ol>
              </div>

              <div className="p-4 rounded-2xl glass-surface-subtle space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Safari en macOS
                </h3>
                <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
                  <li>
                    En la barra superior, abre <strong>Archivo</strong> y elige <strong>“Añadir al Dock...”</strong>.
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* Cross-device Link Share Box */}
          <div className="p-3.5 rounded-xl glass-surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="min-w-0">
              <div className="font-medium text-slate-900 dark:text-white">
                {deviceTab === 'mobile' && !isMobile
                  ? '¿Quieres abrir Nexus en tu celular?'
                  : deviceTab === 'desktop' && isMobile
                  ? '¿Quieres abrir Nexus en tu computadora?'
                  : 'Enlace directo de Nexus'}
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {appUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 font-medium whitespace-nowrap shrink-0"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedUrl ? 'Enlace copiado' : 'Copiar enlace'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
