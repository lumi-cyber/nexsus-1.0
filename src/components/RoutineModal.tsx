import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Hand,
  Mic,
  MousePointerClick,
  Plus,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  EXECUTION_METHOD_META,
  GESTURE_OPTIONS,
} from '../data/defaults';
import {
  ActionType,
  AppItem,
  ExecutionMethod,
  GestureType,
  ModeItem,
  RoutineAction,
  RoutineItem,
  TriggerType,
} from '../types/nexus';
import { mapAiActionsToRoutineActions } from '../utils/nexusEngine';
import { apiUrl } from '../utils/apiClient';

interface RoutineModalProps {
  isOpen: boolean;
  kind: 'routine' | 'mode';
  wakeWord: string;
  apps: AppItem[];
  editingRoutine?: RoutineItem | null;
  editingMode?: ModeItem | null;
  onClose: () => void;
  onSaveRoutine: (routine: RoutineItem) => void;
  onSaveMode: (mode: ModeItem) => void;
}

const ACTION_OPTIONS: Array<{ type: ActionType; label: string }> = [
  { type: 'open_app', label: 'Abrir aplicación' },
  { type: 'open_url', label: 'Abrir enlace personalizado' },
  { type: 'set_dnd', label: 'No molestar' },
  { type: 'set_wifi', label: 'Wi-Fi' },
  { type: 'set_bluetooth', label: 'Bluetooth' },
  { type: 'set_dark_mode', label: 'Tema oscuro / claro' },
  { type: 'set_battery_saver', label: 'Ahorro de batería' },
  { type: 'set_brightness', label: 'Ajustar brillo (%)' },
  { type: 'set_volume', label: 'Ajustar volumen (%)' },
  { type: 'start_timer', label: 'Iniciar temporizador' },
  { type: 'speak_text', label: 'Leer mensaje por voz' },
];

const MODE_ICONS = [
  { key: 'briefcase', label: 'Trabajo' },
  { key: 'moon', label: 'Sueño' },
  { key: 'car', label: 'Conducción' },
  { key: 'dumbbell', label: 'Ejercicio' },
  { key: 'film', label: 'Cine' },
  { key: 'zap', label: 'Enfoque' },
];

const METHOD_LIST: ExecutionMethod[] = ['manual', 'voice', 'automatic', 'gesture', 'custom'];

const AUTO_PRESETS = [
  '08:00 · Lunes a Viernes',
  '23:00 · Todos los días',
  'Batería menor al 20%',
  'Al conectar Bluetooth',
  'Al conectar Wi-Fi de casa',
];

const SHORTCUT_OPTIONS = ['Ninguno', 'Alt+1', 'Alt+2', 'Alt+3', 'Alt+4', 'Alt+5', 'Alt+N', 'Alt+M'];

function MethodIcon({ method }: { method: ExecutionMethod }) {
  switch (method) {
    case 'manual':
      return <MousePointerClick className="w-3.5 h-3.5 shrink-0" />;
    case 'voice':
      return <Mic className="w-3.5 h-3.5 shrink-0" />;
    case 'automatic':
      return <Clock className="w-3.5 h-3.5 shrink-0" />;
    case 'gesture':
      return <Hand className="w-3.5 h-3.5 shrink-0" />;
    case 'custom':
      return <Sliders className="w-3.5 h-3.5 shrink-0" />;
  }
}

function buildActionLabel(type: ActionType, params: RoutineAction['params'], apps: AppItem[]): string {
  switch (type) {
    case 'open_app': {
      const app = apps.find((a) => a.id === params.appId);
      return `Abrir ${app?.name || params.appName || 'aplicación'}`;
    }
    case 'open_url':
      return `Abrir ${params.appName || params.url || 'enlace'}`;
    case 'set_wifi':
      return params.enabled ? 'Activar Wi-Fi' : 'Desactivar Wi-Fi';
    case 'set_bluetooth':
      return params.enabled ? 'Activar Bluetooth' : 'Desactivar Bluetooth';
    case 'set_dnd':
      return params.enabled ? 'Activar No molestar' : 'Desactivar No molestar';
    case 'set_battery_saver':
      return params.enabled ? 'Activar ahorro de batería' : 'Desactivar ahorro de batería';
    case 'set_dark_mode':
      return params.enabled ? 'Activar tema oscuro' : 'Activar tema claro';
    case 'set_brightness':
      return `Brillo al ${params.level ?? 80}%`;
    case 'set_volume':
      return `Volumen al ${params.level ?? 65}%`;
    case 'start_timer':
      return `Temporizador de ${params.minutes ?? 10} min`;
    case 'speak_text':
      return `Decir: "${params.message || 'Listo'}"`;
  }
}

export function RoutineModal({
  isOpen,
  kind,
  wakeWord,
  apps,
  editingRoutine,
  editingMode,
  onClose,
  onSaveRoutine,
  onSaveMode,
}: RoutineModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [executionMethods, setExecutionMethods] = useState<ExecutionMethod[]>(['manual', 'voice']);
  const [voiceCommand, setVoiceCommand] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const [spokenResponse, setSpokenResponse] = useState('');
  const [triggerType, setTriggerType] = useState<TriggerType>('voice');
  const [automaticRule, setAutomaticRule] = useState('');
  const [gestureType, setGestureType] = useState<GestureType>('double_tap');
  const [customRule, setCustomRule] = useState('');
  const [shortcutKey, setShortcutKey] = useState('Ninguno');
  const [scheduleText, setScheduleText] = useState('Manual o por voz');
  const [iconKey, setIconKey] = useState('zap');
  const [actions, setActions] = useState<RoutineAction[]>([]);
  const [newActionType, setNewActionType] = useState<ActionType>('open_app');

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setAiPrompt('');

    if (kind === 'routine' && editingRoutine) {
      setName(editingRoutine.name);
      setExecutionMethods(
        editingRoutine.executionMethods?.length
          ? editingRoutine.executionMethods
          : ['manual', 'voice']
      );
      setVoiceCommand(editingRoutine.voiceCommand);
      setAliasesText(editingRoutine.aliases.join(', '));
      setSpokenResponse(editingRoutine.spokenResponse);
      setTriggerType(editingRoutine.triggerType);
      setAutomaticRule(editingRoutine.automaticRule || editingRoutine.secondaryCondition || '');
      setGestureType(editingRoutine.gestureType || 'double_tap');
      setCustomRule(editingRoutine.customRule || '');
      setShortcutKey(editingRoutine.shortcutKey || 'Ninguno');
      setActions(editingRoutine.actions);
    } else if (kind === 'mode' && editingMode) {
      setName(editingMode.name);
      setDescription(editingMode.description);
      setExecutionMethods(
        editingMode.executionMethods?.length ? editingMode.executionMethods : ['manual', 'voice']
      );
      setVoiceCommand(editingMode.voiceCommand);
      setAliasesText(editingMode.aliases.join(', '));
      setSpokenResponse(editingMode.spokenResponse);
      setAutomaticRule(editingMode.automaticRule || '');
      setGestureType(editingMode.gestureType || 'double_tap');
      setCustomRule(editingMode.customRule || '');
      setShortcutKey(editingMode.shortcutKey || 'Ninguno');
      setScheduleText(editingMode.scheduleText);
      setIconKey(editingMode.iconKey);
      setActions(editingMode.actions);
    } else {
      setName('');
      setDescription('');
      setExecutionMethods(['manual', 'voice']);
      setVoiceCommand('');
      setAliasesText('');
      setSpokenResponse('Acción ejecutada correctamente.');
      setTriggerType('voice');
      setAutomaticRule('');
      setGestureType('double_tap');
      setCustomRule('');
      setShortcutKey('Ninguno');
      setScheduleText('Personalizado');
      setIconKey('zap');
      setActions([
        {
          id: `act-init-${Date.now()}`,
          type: 'open_app',
          label: `Abrir ${apps[0]?.name || 'Spotify'}`,
          params: { appId: apps[0]?.id || 'spotify', appName: apps[0]?.name || 'Spotify' },
        },
      ]);
    }
  }, [isOpen, kind, editingRoutine, editingMode, apps]);

  if (!isOpen) return null;

  const toggleMethod = (method: ExecutionMethod) => {
    setExecutionMethods((prev) => {
      if (prev.includes(method)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== method);
      }
      return [...prev, method];
    });
  };

  const handleAddAction = () => {
    let params: RoutineAction['params'] = {};
    if (newActionType === 'open_app') {
      const defaultApp = apps[0];
      params = { appId: defaultApp?.id || 'spotify', appName: defaultApp?.name || 'Spotify' };
    } else if (newActionType === 'open_url') {
      params = { url: 'https://', appName: 'Mi enlace' };
    } else if (
      newActionType === 'set_wifi' ||
      newActionType === 'set_bluetooth' ||
      newActionType === 'set_dnd' ||
      newActionType === 'set_battery_saver' ||
      newActionType === 'set_dark_mode'
    ) {
      params = { enabled: true };
    } else if (newActionType === 'set_brightness') {
      params = { level: 75 };
    } else if (newActionType === 'set_volume') {
      params = { level: 60 };
    } else if (newActionType === 'start_timer') {
      params = { minutes: 15, message: 'Temporizador Nexus' };
    } else if (newActionType === 'speak_text') {
      params = { message: 'Acción completada' };
    }

    const newAct: RoutineAction = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: newActionType,
      label: buildActionLabel(newActionType, params, apps),
      params,
    };
    setActions((prev) => [...prev, newAct]);
  };

  const updateActionParams = (id: string, patch: Partial<RoutineAction['params']>) => {
    setActions((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const updatedParams = { ...a.params, ...patch };
        return {
          ...a,
          params: updatedParams,
          label: buildActionLabel(a.type, updatedParams, apps),
        };
      })
    );
  };

  const moveAction = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= actions.length) return;
    const copy = [...actions];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    setActions(copy);
  };

  const handleGenerateWithAi = async () => {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setError('');
    try {
      const res = await fetch(apiUrl('/api/nexus/suggest-routine'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: aiPrompt.trim(),
          wakeWord,
          apps: apps.map((a) => ({ id: a.id, name: a.name, category: a.category })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo generar la rutina');
      }
      if (data.name) setName(data.name);
      if (data.voiceCommand) setVoiceCommand(data.voiceCommand);
      if (data.spokenResponse) setSpokenResponse(data.spokenResponse);
      if (Array.isArray(data.actions)) {
        setActions(mapAiActionsToRoutineActions(data.actions, apps));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al conectar con el asistente.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Asigna un nombre claro.');
      return;
    }
    if (executionMethods.includes('voice') && !voiceCommand.trim()) {
      setError('Escribe la frase de activación por voz o desmarca "Por voz".');
      return;
    }
    if (actions.length === 0) {
      setError('Añade al menos una acción en la sección Entonces.');
      return;
    }

    const aliases = aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const normalizedShortcut = shortcutKey !== 'Ninguno' ? shortcutKey : undefined;

    if (kind === 'routine') {
      onSaveRoutine({
        id: editingRoutine?.id || `routine-${Date.now()}`,
        name: name.trim(),
        enabled: editingRoutine ? editingRoutine.enabled : true,
        triggerType,
        voiceCommand: voiceCommand.trim() || name.trim(),
        aliases,
        secondaryCondition: automaticRule.trim() || undefined,
        spokenResponse: spokenResponse.trim() || `${name.trim()} ejecutada.`,
        executionMethods,
        gestureType: executionMethods.includes('gesture') ? gestureType : undefined,
        automaticRule: executionMethods.includes('automatic')
          ? automaticRule.trim() || 'Regla automática activa'
          : undefined,
        customRule: executionMethods.includes('custom')
          ? customRule.trim() || (normalizedShortcut ? `Atajo ${normalizedShortcut}` : 'Regla específica')
          : undefined,
        shortcutKey: executionMethods.includes('custom') ? normalizedShortcut : undefined,
        actions,
        runCount: editingRoutine?.runCount ?? 0,
        lastRunAt: editingRoutine?.lastRunAt,
      });
    } else {
      onSaveMode({
        id: editingMode?.id || `mode-${Date.now()}`,
        name: name.trim(),
        description: description.trim() || 'Modo personalizado.',
        iconKey,
        accentColor: editingMode?.accentColor || '#2563EB',
        voiceCommand: voiceCommand.trim() || name.trim(),
        aliases,
        active: editingMode?.active ?? false,
        scheduleText:
          (executionMethods.includes('automatic') && automaticRule.trim()) ||
          scheduleText.trim() ||
          'Personalizado',
        spokenResponse: spokenResponse.trim() || `${name.trim()} activado.`,
        executionMethods,
        gestureType: executionMethods.includes('gesture') ? gestureType : undefined,
        automaticRule: executionMethods.includes('automatic') ? automaticRule.trim() : undefined,
        customRule: executionMethods.includes('custom')
          ? customRule.trim() || (normalizedShortcut ? `Atajo ${normalizedShortcut}` : 'Regla específica')
          : undefined,
        shortcutKey: executionMethods.includes('custom') ? normalizedShortcut : undefined,
        actions,
      });
    }
    onClose();
  };

  const phraseSuggestions = [
    name ? `Activar ${name}` : 'Hora de enfocarme',
    name ? `${wakeWord || 'Nexus'}, ${name}` : 'Modo enfoque ahora',
    'Empieza ahora',
    'Prepara mi espacio',
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="routine-modal-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[90dvh] flex flex-col glass-panel rounded-t-3xl sm:rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/70 dark:border-white/10 shrink-0">
          <h2 id="routine-modal-title" className="text-lg font-semibold text-slate-900 dark:text-white">
            {kind === 'mode'
              ? editingMode
                ? 'Editar modo'
                : 'Crear nuevo modo'
              : editingRoutine
              ? 'Editar rutina'
              : 'Crear nueva rutina'}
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
          className="flex-1 overflow-y-auto p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-6"
        >
          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50/80 dark:bg-red-950/50 px-3.5 py-2.5 rounded-xl">
              {error}
            </p>
          )}

          {!editingRoutine && !editingMode && (
            <div className="p-4 rounded-xl glass-surface-subtle space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Autocompletar con descripción natural</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ej. Cuando diga hora de estudiar, pon no molestar, abre Notion y pon 25 min"
                  className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={handleGenerateWithAi}
                  disabled={aiLoading || !aiPrompt.trim()}
                  className="px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  {aiLoading ? 'Generando...' : 'Generar pasos'}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                Nombre
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={kind === 'mode' ? 'Ej. Modo Lectura' : 'Ej. Preparar oficina'}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {kind === 'mode' ? (
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                  Icono del modo
                </label>
                <select
                  value={iconKey}
                  onChange={(e) => setIconKey(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {MODE_ICONS.map((ic) => (
                    <option key={ic.key} value={ic.key}>
                      {ic.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                  Respuesta hablada al ejecutarse
                </label>
                <input
                  type="text"
                  value={spokenResponse}
                  onChange={(e) => setSpokenResponse(e.target.value)}
                  placeholder="Listo, ejecutado."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}
          </div>

          {kind === 'mode' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                  Descripción
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ajusta el dispositivo automáticamente"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                  Respuesta hablada al activarse
                </label>
                <input
                  type="text"
                  value={spokenResponse}
                  onChange={(e) => setSpokenResponse(e.target.value)}
                  placeholder="Modo activado."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          )}

          {/* Execution Methods Selection */}
          <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                ¿Cómo quieres ejecutar esta acción?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Puedes seleccionar uno o varios métodos de activación.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {METHOD_LIST.map((method) => {
                const selected = executionMethods.includes(method);
                const meta = EXECUTION_METHOD_META[method];
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => toggleMethod(method)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                      selected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'glass-surface-subtle text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-white/10'
                    }`}
                  >
                    <MethodIcon method={method} />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conditional Voice Phrase Config */}
          {executionMethods.includes('voice') && (
            <div className="p-4 rounded-xl glass-surface-subtle space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Frase de activación por voz (totalmente libre)
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Frase exacta que dirás
                  </label>
                  <input
                    type="text"
                    value={voiceCommand}
                    onChange={(e) => setVoiceCommand(e.target.value)}
                    placeholder="Ej. Hora de estudiar, Pon música, Nexus modo lectura..."
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Frases alternativas (separadas por coma)
                  </label>
                  <input
                    type="text"
                    value={aliasesText}
                    onChange={(e) => setAliasesText(e.target.value)}
                    placeholder="empezar estudio, modo concentrado"
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {phraseSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setVoiceCommand(s)}
                    className="px-2.5 py-1 text-xs rounded-lg bg-white/75 dark:bg-slate-800/80 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-blue-500 transition-colors"
                  >
                    Usar “{s}”
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Conditional Automatic Rule */}
          {executionMethods.includes('automatic') && (
            <div className="p-4 rounded-xl glass-surface-subtle space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                Disparador automático
              </h4>
              <input
                type="text"
                value={automaticRule}
                onChange={(e) => setAutomaticRule(e.target.value)}
                placeholder="Ej. 08:00 · Lun–Vie, Batería < 20%, Al conectar Bluetooth"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="flex flex-wrap gap-1.5">
                {AUTO_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAutomaticRule(preset)}
                    className="px-2.5 py-1 text-xs rounded-lg bg-white/75 dark:bg-slate-800/80 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-blue-500"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Conditional Gesture Trigger */}
          {executionMethods.includes('gesture') && (
            <div className="p-4 rounded-xl glass-surface-subtle space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                Gesto asignado (puedes probarlo en la Superficie de Gestos)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {GESTURE_OPTIONS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGestureType(g.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      gestureType === g.id
                        ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200'
                        : 'border-slate-200/80 dark:border-white/10 bg-white/60 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">{g.label}</div>
                    <div className="text-[11px] opacity-80">{g.hint}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Conditional Custom / Specific Rule */}
          {executionMethods.includes('custom') && (
            <div className="p-4 rounded-xl glass-surface-subtle space-y-3">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                Regla personalizada o específica
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Descripción de regla específica
                  </label>
                  <input
                    type="text"
                    value={customRule}
                    onChange={(e) => setCustomRule(e.target.value)}
                    placeholder="Ej. Solo en oficina + Wi-Fi activo"
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Atajo de teclado directo
                  </label>
                  <select
                    value={shortcutKey}
                    onChange={(e) => setShortcutKey(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white"
                  >
                    {SHORTCUT_OPTIONS.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Section: ENTONCES (Actions) */}
          <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Entonces (Acciones a ejecutar)
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {actions.length} {actions.length === 1 ? 'acción' : 'acciones'}
              </span>
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-white/10 border border-slate-200/80 dark:border-white/10 rounded-xl overflow-hidden">
              {actions.map((action, index) => (
                <div
                  key={action.id}
                  className="p-3.5 bg-white/60 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex-1 space-y-2">
                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                      {index + 1}. {action.label}
                    </div>

                    {action.type === 'open_app' && (
                      <select
                        value={action.params.appId || ''}
                        onChange={(e) => {
                          const found = apps.find((a) => a.id === e.target.value);
                          updateActionParams(action.id, {
                            appId: e.target.value,
                            appName: found?.name || e.target.value,
                          });
                        }}
                        className="w-full sm:w-64 px-3 py-1.5 text-xs rounded-lg border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white"
                      >
                        {apps.map((app) => (
                          <option key={app.id} value={app.id}>
                            {app.name} ({app.category})
                          </option>
                        ))}
                      </select>
                    )}

                    {action.type === 'open_url' && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={action.params.appName || ''}
                          onChange={(e) => updateActionParams(action.id, { appName: e.target.value })}
                          placeholder="Nombre del enlace"
                          className="sm:w-40 px-3 py-1.5 text-xs rounded-lg border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white"
                        />
                        <input
                          type="url"
                          value={action.params.url || ''}
                          onChange={(e) => updateActionParams(action.id, { url: e.target.value })}
                          placeholder="https://..."
                          className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white"
                        />
                      </div>
                    )}

                    {(action.type === 'set_wifi' ||
                      action.type === 'set_bluetooth' ||
                      action.type === 'set_dnd' ||
                      action.type === 'set_battery_saver' ||
                      action.type === 'set_dark_mode') && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateActionParams(action.id, { enabled: true })}
                          className={`px-3 py-1 text-xs font-medium rounded-lg border ${
                            action.params.enabled
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-slate-300/80 dark:border-white/15 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Activar
                        </button>
                        <button
                          type="button"
                          onClick={() => updateActionParams(action.id, { enabled: false })}
                          className={`px-3 py-1 text-xs font-medium rounded-lg border ${
                            !action.params.enabled
                              ? 'bg-slate-900 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-900 dark:border-slate-200'
                              : 'border-slate-300/80 dark:border-white/15 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Desactivar
                        </button>
                      </div>
                    )}

                    {(action.type === 'set_brightness' || action.type === 'set_volume') && (
                      <div className="flex items-center gap-3 max-w-xs">
                        <input
                          type="range"
                          min={action.type === 'set_brightness' ? 20 : 0}
                          max={100}
                          value={Number(action.params.level ?? 70)}
                          onChange={(e) =>
                            updateActionParams(action.id, { level: Number(e.target.value) })
                          }
                          className="flex-1 accent-blue-600"
                        />
                        <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 w-10 text-right">
                          {action.params.level ?? 70}%
                        </span>
                      </div>
                    )}

                    {action.type === 'start_timer' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={Number(action.params.minutes ?? 15)}
                          onChange={(e) =>
                            updateActionParams(action.id, { minutes: Number(e.target.value) })
                          }
                          className="w-20 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white"
                        />
                        <span className="text-xs text-slate-500">min</span>
                        <input
                          type="text"
                          value={action.params.message || ''}
                          onChange={(e) => updateActionParams(action.id, { message: e.target.value })}
                          placeholder="Etiqueta"
                          className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white"
                        />
                      </div>
                    )}

                    {action.type === 'speak_text' && (
                      <input
                        type="text"
                        value={action.params.message || ''}
                        onChange={(e) => updateActionParams(action.id, { message: e.target.value })}
                        placeholder="Texto que se leerá en voz alta"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 text-slate-900 dark:text-white"
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => moveAction(index, -1)}
                      disabled={index === 0}
                      aria-label="Subir acción"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-white/70 dark:hover:bg-white/10 disabled:opacity-30"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveAction(index, 1)}
                      disabled={index === actions.length - 1}
                      aria-label="Bajar acción"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-white/70 dark:hover:bg-white/10 disabled:opacity-30"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActions((prev) => prev.filter((a) => a.id !== action.id))}
                      aria-label="Eliminar acción"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <select
                value={newActionType}
                onChange={(e) => setNewActionType(e.target.value as ActionType)}
                className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.type} value={opt.type}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddAction}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-900 dark:text-white glass-surface-subtle hover:bg-white/80 dark:hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Añadir acción</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200/70 dark:border-white/10">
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
              Guardar cambios
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
