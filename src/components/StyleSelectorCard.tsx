import { Palette } from 'lucide-react';
import { UI_STYLES } from '../data/defaults';
import { UIStyleId } from '../types/nexus';

interface StyleSelectorCardProps {
  currentStyle: UIStyleId;
  onSelectStyle: (style: UIStyleId) => void;
}

function StyleSwatchPreview({ styleId }: { styleId: UIStyleId }) {
  switch (styleId) {
    case 'glass':
      return (
        <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-white/90 via-blue-100/80 to-indigo-200/70 border border-white shadow-sm shrink-0" />
      );
    case 'neumorphism':
      return (
        <span className="w-7 h-7 rounded-lg bg-[#e4e9f2] shadow-[-2px_-2px_4px_#ffffff,2px_2px_4px_#b5bfd1] shrink-0" />
      );
    case 'minimalism':
      return (
        <span className="w-7 h-7 rounded-md bg-white border border-zinc-300 flex items-center justify-center shrink-0">
          <span className="w-2.5 h-0.5 bg-zinc-900" />
        </span>
      );
    case 'claymorphism':
      return (
        <span className="w-7 h-7 rounded-xl bg-gradient-to-b from-white to-indigo-100 border border-white shadow-[0_3px_6px_rgba(99,102,241,0.22),inset_0_-2px_4px_rgba(129,140,248,0.35)] shrink-0" />
      );
    case 'flat':
      return (
        <span className="w-7 h-7 rounded-md bg-blue-600 border-2 border-slate-900/20 shrink-0" />
      );
    case 'material':
      return (
        <span className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 shadow-[0_2px_5px_rgba(0,0,0,0.18)] flex items-center justify-center shrink-0">
          <span className="w-3 h-3 rounded bg-blue-600" />
        </span>
      );
    case 'bento':
      return (
        <span className="w-7 h-7 rounded-lg bg-zinc-100 border border-zinc-300 p-1 grid grid-cols-2 gap-0.5 shrink-0">
          <span className="bg-blue-600 rounded-[2px] col-span-2" />
          <span className="bg-zinc-400 rounded-[2px]" />
          <span className="bg-zinc-800 rounded-[2px]" />
        </span>
      );
    case 'y2k':
      return (
        <span className="w-7 h-7 rounded-lg bg-gradient-to-b from-white via-sky-200 to-blue-400 border border-blue-600 shadow-[inset_0_1px_0_#ffffff] shrink-0" />
      );
  }
}

export function StyleSelectorCard({ currentStyle, onSelectStyle }: StyleSelectorCardProps) {
  const activeMeta = UI_STYLES.find((s) => s.id === currentStyle) || UI_STYLES[0];

  return (
    <section className="rounded-2xl glass-panel p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Palette className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            Estilo de interfaz
          </h3>
        </div>
        <span className="text-xs font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
          {activeMeta.name}
        </span>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-300">
        {activeMeta.description}
      </p>

      <div className="grid grid-cols-2 gap-2">
        {UI_STYLES.map((style) => {
          const isSelected = currentStyle === style.id;
          return (
            <button
              key={style.id}
              type="button"
              onClick={() => onSelectStyle(style.id)}
              aria-pressed={isSelected}
              className={`min-h-[44px] px-2.5 py-2 rounded-xl text-left flex items-center gap-2.5 transition-all ${
                isSelected
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'glass-surface-subtle text-slate-800 dark:text-slate-100 hover:bg-white/85 dark:hover:bg-white/10'
              }`}
            >
              <StyleSwatchPreview styleId={style.id} />
              <span className="text-xs font-medium truncate">{style.name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
