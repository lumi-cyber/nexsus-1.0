import { Download, Plus } from 'lucide-react';
import { NexusLogo } from './NexusLogo';

export type NavTab = 'modes' | 'routines' | 'apps' | 'workspace' | 'activity';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onCreateRoutine: () => void;
  showInstallButton?: boolean;
  onOpenInstallModal?: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'modes', label: 'Modos' },
  { id: 'routines', label: 'Rutinas' },
  { id: 'apps', label: 'Aplicaciones' },
  { id: 'workspace', label: 'Google' },
  { id: 'activity', label: 'Historial' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onCreateRoutine,
  showInstallButton,
  onOpenInstallModal,
}: TopBarProps) {
  return (
    <header className="relative md:sticky md:top-0 z-30 glass-panel border-x-0 border-t-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('modes')}
          className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded-lg"
        >
          <NexusLogo className="w-7 h-7 shrink-0" />
          <span>Nexus</span>
        </button>

        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-6"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'border-blue-600 text-slate-900 dark:text-white dark:border-blue-400'
                    : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {showInstallButton && onOpenInstallModal && (
            <button
              type="button"
              onClick={onOpenInstallModal}
              aria-label="Descargar app para celular o computadora"
              title="Descargar app para celular o computadora"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[40px] text-sm font-medium text-slate-800 dark:text-slate-100 glass-surface-subtle hover:bg-white/80 dark:hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <Download className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="hidden sm:inline">Descargar app</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCreateRoutine}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 active:scale-[0.98] rounded-xl transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nueva rutina</span>
          </button>
        </div>
      </div>
    </header>
  );
}
