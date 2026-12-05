import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AppCategory, AppItem } from '../types/nexus';

interface AddAppModalProps {
  isOpen: boolean;
  editingApp?: AppItem | null;
  onClose: () => void;
  onSave: (app: AppItem) => void;
}

const CATEGORIES: AppCategory[] = [
  'Música',
  'Productividad',
  'Navegación',
  'Comunicación',
  'Entretenimiento',
  'Utilidades',
];

export function AddAppModal({ isOpen, editingApp, onClose, onSave }: AddAppModalProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('https://');
  const [category, setCategory] = useState<AppCategory>('Utilidades');
  const [description, setDescription] = useState('');
  const [customVoicePhrase, setCustomVoicePhrase] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingApp) {
      setName(editingApp.name);
      setUrl(editingApp.url);
      setCategory(editingApp.category);
      setDescription(editingApp.description);
      setCustomVoicePhrase(editingApp.customVoicePhrase || '');
      setKeywordsText(editingApp.keywords.join(', '));
    } else {
      setName('');
      setUrl('https://');
      setCategory('Utilidades');
      setDescription('');
      setCustomVoicePhrase('');
      setKeywordsText('');
    }
  }, [isOpen, editingApp]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    if (!trimmedName) {
      setError('Escribe el nombre de la aplicación.');
      return;
    }
    if (!trimmedUrl || (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://'))) {
      setError('Ingresa una URL válida que comience con https:// o http://');
      return;
    }

    const keywords = keywordsText
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    if (!keywords.includes(trimmedName.toLowerCase())) {
      keywords.unshift(trimmedName.toLowerCase());
    }

    onSave({
      id: editingApp?.id || `custom-app-${Date.now()}`,
      name: trimmedName,
      category,
      url: trimmedUrl,
      description: description.trim() || 'Aplicación personalizada',
      accentHex: editingApp?.accentHex || '#2563EB',
      iconKey: editingApp?.iconKey || 'globe',
      keywords,
      customVoicePhrase: customVoicePhrase.trim() || undefined,
      custom: editingApp ? editingApp.custom : true,
    });

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-app-title"
    >
      <div className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col glass-panel rounded-t-3xl sm:rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/70 dark:border-white/10 shrink-0">
          <h2 id="add-app-title" className="text-lg font-semibold text-slate-900 dark:text-white">
            {editingApp ? `Personalizar ${editingApp.name}` : 'Añadir aplicación'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-white/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4"
        >
          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50/80 dark:bg-red-950/50 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Nombre de la aplicación
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Slack, Figma, Tidal..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Frase de voz personalizada (opcional)
            </label>
            <input
              type="text"
              value={customVoicePhrase}
              onChange={(e) => setCustomVoicePhrase(e.target.value)}
              placeholder="Ej. Pon mis canciones, Abre mi correo, Ver series..."
              className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Dirección web o enlace directo
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://app.slack.com"
              className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                Categoría
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AppCategory)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                Palabras clave de voz
              </label>
              <input
                type="text"
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="equipo, mensajes, chat"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              Descripción breve
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Comunicación y canales de trabajo"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors"
            >
              Guardar aplicación
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
