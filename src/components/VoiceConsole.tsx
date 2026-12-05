import React, { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Bluetooth,
  Clock,
  Download,
  ExternalLink,
  Hand,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Moon,
  Pause,
  Play,
  Send,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ACTIVATION_PHRASE_PRESETS,
  APP_COMMAND_TEMPLATES,
  GESTURE_OPTIONS,
  VOICE_PROFILES,
} from '../data/defaults';
import {
  ActiveTimer,
  AppItem,
  DeviceState,
  ExecutionLog,
  GestureType,
  InterpretResponse,
  ModeItem,
  NexusSettings,
  RoutineItem,
} from '../types/nexus';
import { speakNexusReply } from '../utils/nexusEngine';
import { getDeviceAppUrl } from '../utils/deviceLinks';
import { IconGlyph } from './IconGlyph';
import { StyleSelectorCard } from './StyleSelectorCard';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SystemVoiceInfo {
  name: string;
  lang: string;
  voiceURI: string;
}

interface VoiceConsoleProps {
  settings: NexusSettings;
  onUpdateSettings: (patch: Partial<NexusSettings>) => void;
  deviceState: DeviceState;
  onUpdateDeviceState: (patch: Partial<DeviceState>) => void;
  activeMode: ModeItem | undefined;
  onDeactivateMode: () => void;
  onExecuteCommand: (text: string, source: 'voice' | 'manual', fromContinuous: boolean) => Promise<void>;
  onTriggerGesture: (gesture: GestureType) => void;
  modes: ModeItem[];
  routines: RoutineItem[];
  isProcessing: boolean;
  lastLog: ExecutionLog | null;
  pendingSuggestedRoutine: InterpretResponse['suggestedRoutine'] | null;
  onAcceptSuggestedRoutine: () => void;
  onDismissSuggestedRoutine: () => void;
  timers: ActiveTimer[];
  onToggleTimer: (id: string) => void;
  onRemoveTimer: (id: string) => void;
  quickSuggestions: string[];
  isOnline: boolean;
  onOpenScreenOff: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isMobile: boolean;
  onInstallPWA: () => Promise<boolean>;
  onOpenInstallModal: () => void;
  commandInputRef?: React.RefObject<HTMLInputElement | null>;
}

function formatTimerSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoiceConsole({
  settings,
  onUpdateSettings,
  deviceState,
  onUpdateDeviceState,
  activeMode,
  onDeactivateMode,
  onExecuteCommand,
  onTriggerGesture,
  modes,
  routines,
  isProcessing,
  lastLog,
  pendingSuggestedRoutine,
  onAcceptSuggestedRoutine,
  onDismissSuggestedRoutine,
  timers,
  onToggleTimer,
  onRemoveTimer,
  quickSuggestions,
  isOnline,
  onOpenScreenOff,
  isInstallable,
  isInstalled,
  isIOS,
  isMobile,
  onInstallPWA,
  onOpenInstallModal,
  commandInputRef,
}: VoiceConsoleProps) {
  const [commandInput, setCommandInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [micError, setMicError] = useState('');
  const [showVoiceConfig, setShowVoiceConfig] = useState(false);
  const [systemVoices, setSystemVoices] = useState<SystemVoiceInfo[]>([]);
  const [gestureFeedback, setGestureFeedback] = useState('');
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const continuousRef = useRef(settings.continuousListening);
  const manualStopRef = useRef(false);
  const onExecuteRef = useRef(onExecuteCommand);
  const lastRecognitionStartRef = useRef<number>(0);

  // Gesture tracking refs
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    continuousRef.current = settings.continuousListening;
  }, [settings.continuousListening]);

  useEffect(() => {
    onExecuteRef.current = onExecuteCommand;
  }, [onExecuteCommand]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices().map((v) => ({
        name: v.name,
        lang: v.lang,
        voiceURI: v.voiceURI,
      }));
      // Sort Spanish voices first for convenience
      list.sort((a, b) => {
        const aEs = a.lang.toLowerCase().startsWith('es') ? 0 : 1;
        const bEs = b.lang.toLowerCase().startsWith('es') ? 0 : 1;
        if (aEs !== bEs) return aEs - bEs;
        return a.name.localeCompare(b.name);
      });
      setSystemVoices(list);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
          .webkitSpeechRecognition
    );

  const stopListening = () => {
    manualStopRef.current = true;
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop error
    }
    setIsListening(false);
    setInterimText('');
  };

  const startListening = () => {
    if (!speechSupported) {
      setMicError('Tu navegador no admite reconocimiento de voz Web Speech. Usa el campo de comando abajo.');
      return;
    }

    setMicError('');
    manualStopRef.current = false;

    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) return;

    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore previous instance
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = settings.language;
    recognition.continuous = settings.continuousListening;
    recognition.interimResults = true;

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) {
          finalTranscript += `${txt} `;
        } else {
          interim += txt;
        }
      }

      setInterimText(interim.trim());

      if (finalTranscript.trim()) {
        const spoken = finalTranscript.trim();
        setInterimText('');
        void onExecuteRef.current(
          spoken,
          'voice',
          continuousRef.current && settings.requireWakeWordPrefix
        );
        if (!continuousRef.current) {
          setIsListening(false);
        }
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setMicError('Permiso de micrófono denegado. Habilítalo en tu navegador o escribe el comando.');
        manualStopRef.current = true;
        setIsListening(false);
      } else if (event.error === 'no-speech') {
        if (!continuousRef.current) {
          setIsListening(false);
        }
      } else if (event.error !== 'aborted') {
        setMicError(`No se pudo captar el audio (${event.error}).`);
        setIsListening(false);
      }
    };

    recognition.onend = () => {
      if (continuousRef.current && !manualStopRef.current) {
        const elapsed = Date.now() - lastRecognitionStartRef.current;
        // Guard against rapid restart loops on mobile Safari / Android WebView
        if (isMobile && elapsed < 700) {
          setIsListening(false);
          return;
        }
        window.setTimeout(() => {
          if (manualStopRef.current) return;
          try {
            lastRecognitionStartRef.current = Date.now();
            recognition.start();
          } catch {
            setIsListening(false);
          }
        }, 180);
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = recognition;
    try {
      lastRecognitionStartRef.current = Date.now();
      recognition.start();
      setIsListening(true);
    } catch {
      setMicError('No se pudo iniciar el micrófono.');
      setIsListening(false);
    }
  };

  useEffect(() => {
    return () => {
      manualStopRef.current = true;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || isProcessing) return;
    setCommandInput('');
    void onExecuteCommand(trimmed, 'manual', false);
  };

  const handleTestVoice = () => {
    const label = settings.wakeWord.trim() || 'Nexus';
    speakNexusReply(`Hola, soy ${label}. Tu rutina y modos por voz están listos.`, {
      lang: settings.language,
      enabled: true,
      voiceProfileId: settings.voiceProfileId,
      pitch: settings.voicePitch,
      rate: settings.voiceRate,
    });
  };

  const fireGestureWithFeedback = (gesture: GestureType) => {
    const label = GESTURE_OPTIONS.find((g) => g.id === gesture)?.label || gesture;
    setGestureFeedback(`Gesto detectado: ${label}`);
    onTriggerGesture(gesture);
    window.setTimeout(() => setGestureFeedback(''), 2200);
  };

  const handlePadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      pointerStartRef.current = null;
      fireGestureWithFeedback('long_press');
    }, 550);
  };

  const handlePadPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (dy < -42 && Math.abs(dy) > Math.abs(dx)) {
      fireGestureWithFeedback('swipe_up');
      return;
    }
    if (dx < -42 && Math.abs(dx) > Math.abs(dy)) {
      fireGestureWithFeedback('swipe_left');
      return;
    }

    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      lastTapRef.current = 0;
      fireGestureWithFeedback('double_tap');
    } else {
      lastTapRef.current = now;
    }
  };

  const gestureBindings = [
    ...modes
      .filter((m) => m.executionMethods?.includes('gesture') && m.gestureType)
      .map((m) => ({
        name: m.name,
        gesture: m.gestureType as GestureType,
      })),
    ...routines
      .filter((r) => r.enabled && r.executionMethods?.includes('gesture') && r.gestureType)
      .map((r) => ({
        name: r.name,
        gesture: r.gestureType as GestureType,
      })),
  ];

  const activeWake = settings.wakeWord.trim() || 'Nexus';

  return (
    <aside className="space-y-4">
      {/* Primary Glass Voice Command Card */}
      <section className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Control por voz · {activeWake}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Personaliza tu frase de activación y elige la voz del asistente
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenScreenOff}
              title="Modo pantalla apagada"
              aria-label="Activar modo pantalla apagada"
              className="min-h-[40px] px-2.5 inline-flex items-center gap-1.5 rounded-xl border glass-surface-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10 transition-colors"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Standby</span>
              <span className="hidden sm:inline">Pantalla apagada</span>
            </button>

            <button
              type="button"
              onClick={() => setShowVoiceConfig((v) => !v)}
              aria-expanded={showVoiceConfig}
              aria-label="Personalizar voz y frases"
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                showVoiceConfig
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'glass-surface-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!isOnline && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Sin internet: abrir apps, modos locales y música descargada siguen activos.</span>
          </div>
        )}

        {!isInstalled && (
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl glass-surface-subtle text-xs">
            <span className="text-slate-700 dark:text-slate-200">
              Descarga Nexus en tu celular o computadora
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {isInstallable ? (
                <button
                  type="button"
                  onClick={() => void onInstallPWA()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Instalar</span>
                </button>
              ) : isIOS ? (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Instalar en iOS</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenInstallModal}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Celular / PC</span>
                </button>
              )}
            </div>
          </div>
        )}

        {showIOSGuide && (
          <div className="p-3 rounded-xl glass-surface-subtle text-xs text-slate-700 dark:text-slate-200 flex items-start justify-between gap-2">
            <span>
              En Safari, pulsa el botón <strong>Compartir</strong> y elige <strong>“Añadir a pantalla de inicio”</strong> para usar Nexus como app.
            </span>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="text-slate-500 hover:text-slate-800 dark:hover:text-white shrink-0"
              aria-label="Cerrar guía"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {showVoiceConfig && (
          <div className="p-4 rounded-xl glass-surface-subtle space-y-4 text-xs">
            {/* Custom Activation Phrase */}
            <div className="space-y-2">
              <label className="block font-semibold text-slate-800 dark:text-slate-200">
                Frase o palabra de activación personalizada
              </label>
              <input
                type="text"
                value={settings.wakeWord}
                onChange={(e) => onUpdateSettings({ wakeWord: e.target.value })}
                placeholder="Ej. Nexus, Oye Nexus, Asistente, Sistema..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/75 text-slate-900 dark:text-white font-mono"
              />
              <div className="flex flex-wrap gap-1.5">
                {ACTIVATION_PHRASE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateSettings({ wakeWord: preset })}
                    className={`px-2.5 py-1 rounded-lg border transition-colors ${
                      settings.wakeWord === preset
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white/70 dark:bg-slate-800/70 border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* App Open Phrase Template */}
            <div className="space-y-1.5">
              <label className="block font-semibold text-slate-800 dark:text-slate-200">
                Formato de comando para abrir aplicaciones
              </label>
              <select
                value={settings.appOpenTemplate}
                onChange={(e) => onUpdateSettings({ appOpenTemplate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/75 text-slate-900 dark:text-white"
              >
                {APP_COMMAND_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.template}>
                    {tpl.template.replace('{frase}', activeWake).replace('{app}', 'Spotify')}
                  </option>
                ))}
              </select>
            </div>

            {/* Voice Selection (Curated Profiles + Browser System Voices) */}
            <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <label className="font-semibold text-slate-800 dark:text-slate-200">
                  Voz del asistente ({VOICE_PROFILES.length + systemVoices.length} disponibles)
                </label>
                <button
                  type="button"
                  onClick={handleTestVoice}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Probar voz</span>
                </button>
              </div>

              <select
                value={settings.voiceProfileId}
                onChange={(e) => {
                  const id = e.target.value;
                  const profile = VOICE_PROFILES.find((p) => p.id === id);
                  if (profile) {
                    onUpdateSettings({
                      voiceProfileId: id,
                      voicePitch: profile.pitch,
                      voiceRate: profile.rate,
                      language: (profile.lang as NexusSettings['language']) || settings.language,
                    });
                  } else {
                    onUpdateSettings({ voiceProfileId: id });
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/75 text-slate-900 dark:text-white"
              >
                <optgroup label="Perfiles de voz Nexus">
                  {VOICE_PROFILES.map((vp) => (
                    <option key={vp.id} value={vp.id}>
                      {vp.label} — {vp.description}
                    </option>
                  ))}
                </optgroup>
                {systemVoices.length > 0 && (
                  <optgroup label="Voces instaladas en tu dispositivo">
                    {systemVoices.map((sv) => (
                      <option key={sv.voiceURI} value={`system:${sv.voiceURI}`}>
                        {sv.name} ({sv.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                    <span>Tono</span>
                    <span className="font-mono tabular-nums">{settings.voicePitch.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.7}
                    max={1.4}
                    step={0.05}
                    value={settings.voicePitch}
                    onChange={(e) => onUpdateSettings({ voicePitch: Number(e.target.value) })}
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                    <span>Velocidad</span>
                    <span className="font-mono tabular-nums">{settings.voiceRate.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={settings.voiceRate}
                    onChange={(e) => onUpdateSettings({ voiceRate: Number(e.target.value) })}
                    className="w-full accent-blue-600"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ voiceFeedbackEnabled: !settings.voiceFeedbackEnabled })
                }
                className={`px-3 py-2 rounded-xl border font-medium text-left transition-colors ${
                  settings.voiceFeedbackEnabled
                    ? 'border-blue-600 bg-blue-50/80 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-slate-300/80 dark:border-white/15 text-slate-600 dark:text-slate-400'
                }`}
              >
                Respuesta hablada: {settings.voiceFeedbackEnabled ? 'Sí' : 'No'}
              </button>

              <select
                value={settings.language}
                onChange={(e) =>
                  onUpdateSettings({
                    language: e.target.value as NexusSettings['language'],
                  })
                }
                aria-label="Idioma de reconocimiento"
                className="px-2.5 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/75 text-slate-900 dark:text-white"
              >
                <option value="es-ES">Reconocer es-ES</option>
                <option value="es-MX">Reconocer es-MX</option>
                <option value="es-419">Reconocer es-419</option>
                <option value="en-US">Reconocer en-US</option>
              </select>
            </div>

            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-slate-700 dark:text-slate-300 font-medium">
                Escucha continua (opcional: exigir “{activeWake}”)
              </span>
              <input
                type="checkbox"
                checked={settings.continuousListening}
                onChange={(e) => {
                  const checked = e.target.checked;
                  onUpdateSettings({ continuousListening: checked });
                  if (isListening) {
                    stopListening();
                  }
                }}
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>
          </div>
        )}

        {/* Prominent Microphone Trigger */}
        <button
          type="button"
          onClick={isListening ? stopListening : startListening}
          disabled={isProcessing}
          className={`w-full min-h-[52px] px-4 py-3 rounded-xl font-medium text-sm flex items-center justify-center gap-3 transition-all active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
            isListening
              ? 'bg-red-600 hover:bg-red-700 text-white'
              : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/25'
          }`}
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Interpretando comando...</span>
            </>
          ) : isListening ? (
            <>
              <MicOff className="w-5 h-5" />
              <span>
                {settings.continuousListening
                  ? `Escuchando “${activeWake}” (detener)`
                  : 'Escuchando tu voz (toca para detener)'}
              </span>
            </>
          ) : (
            <>
              <Mic className="w-5 h-5" />
              <span>Hablar con {activeWake}</span>
            </>
          )}
        </button>

        {isListening && (
          <div className="px-3.5 py-2.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200">
            {interimText ? (
              <span className="font-mono">“{interimText}”</span>
            ) : (
              <span>
                Habla ahora: ej. “{quickSuggestions[0]}” o cualquier frase personalizada
              </span>
            )}
          </div>
        )}

        {micError && (
          <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50/85 dark:bg-amber-950/45 px-3 py-2 rounded-xl">
            {micError}
          </p>
        )}

        {/* Quick text command input */}
        <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
          <input
            ref={commandInputRef}
            id="nexus-command-input"
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder={
              isMobile
                ? `Comando rápido (ej. ${quickSuggestions[0]})`
                : `Comando o Ctrl+K (ej. ${quickSuggestions[0]})`
            }
            className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[44px] text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={!commandInput.trim() || isProcessing}
            aria-label="Ejecutar comando"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40 transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* One-tap voice command examples */}
        <div className="flex flex-wrap gap-1.5">
          {quickSuggestions.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => void onExecuteCommand(phrase, 'manual', false)}
              disabled={isProcessing}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 glass-surface-subtle hover:bg-white/85 dark:hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
            >
              “{phrase}”
            </button>
          ))}
        </div>

        {/* Last Execution Response & Opened Apps */}
        {lastLog && (
          <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                {lastLog.matchedName}
              </span>
              <span className="font-mono tabular-nums shrink-0">{lastLog.timestamp}</span>
            </div>

            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {lastLog.summary}
            </p>

            {lastLog.openedApps.length > 0 && (
              <div className="space-y-1.5">
                {lastLog.openedApps.map((app: AppItem) => (
                  <a
                    key={app.id}
                    href={getDeviceAppUrl(app, isMobile)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl glass-surface-subtle hover:bg-white/85 dark:hover:bg-white/10 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: app.accentHex }}
                      >
                        <IconGlyph iconKey={app.iconKey} className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          Abrir {app.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {app.category}
                        </div>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {pendingSuggestedRoutine && (
          <div className="p-3.5 rounded-xl border border-blue-300/80 dark:border-blue-700 bg-blue-50/75 dark:bg-blue-950/40 space-y-2.5">
            <div className="text-xs font-semibold text-blue-900 dark:text-blue-200">
              Rutina detectada por voz: {pendingSuggestedRoutine.name}
            </div>
            <div className="text-xs text-blue-800 dark:text-blue-300 font-mono">
              Comando: “{pendingSuggestedRoutine.voiceCommand}”
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onAcceptSuggestedRoutine}
                className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                Guardar rutina
              </button>
              <button
                type="button"
                onClick={onDismissSuggestedRoutine}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 rounded-lg"
              >
                Descartar
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Interactive Gesture Pad */}
      <section className="rounded-2xl glass-panel p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Hand className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Superficie de gestos
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {gestureBindings.length} asignados
          </span>
        </div>

        <div
          onPointerDown={handlePadPointerDown}
          onPointerUp={handlePadPointerUp}
          onPointerCancel={() => {
            pointerStartRef.current = null;
            if (longPressTimerRef.current) {
              window.clearTimeout(longPressTimerRef.current);
              longPressTimerRef.current = null;
            }
          }}
          onPointerLeave={() => {
            if (longPressTimerRef.current) {
              window.clearTimeout(longPressTimerRef.current);
              longPressTimerRef.current = null;
            }
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fireGestureWithFeedback('double_tap');
            }
          }}
          className="touch-none select-none cursor-pointer rounded-xl glass-surface-subtle p-4 text-center space-y-1.5 active:scale-[0.99] transition-transform"
        >
          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
            {gestureFeedback || 'Haz doble toque, mantén pulsado o desliza arriba / izquierda'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {gestureBindings.length > 0
              ? gestureBindings
                  .slice(0, 3)
                  .map((b) => {
                    const gLabel = GESTURE_OPTIONS.find((g) => g.id === b.gesture)?.label || b.gesture;
                    return `${gLabel}: ${b.name}`;
                  })
                  .join(' · ')
              : 'Asigna el método "Por gesto" al crear o editar un modo o rutina'}
          </div>
        </div>
      </section>

      {/* Active Mode Banner */}
      {activeMode && (
        <section className="rounded-2xl glass-panel-active p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: activeMode.accentColor }}
            >
              <IconGlyph iconKey={activeMode.iconKey} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-blue-700 dark:text-blue-300 font-medium">
                Modo activo
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {activeMode.name}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onDeactivateMode}
            className="px-3 py-2 min-h-[40px] text-xs font-medium text-slate-800 dark:text-slate-100 glass-surface-subtle hover:bg-white/80 dark:hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            Desactivar
          </button>
        </section>
      )}

      {/* Active Timers */}
      {timers.length > 0 && (
        <section className="rounded-2xl glass-panel p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Temporizadores activos
            </h3>
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-white/10">
            {timers.map((timer) => (
              <div key={timer.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {timer.label}
                    </div>
                    <div className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatTimerSeconds(timer.remainingSeconds)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleTimer(timer.id)}
                    aria-label={timer.running ? 'Pausar temporizador' : 'Reanudar temporizador'}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10"
                  >
                    {timer.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveTimer(timer.id)}
                    aria-label="Eliminar temporizador"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50/70 dark:hover:bg-red-950/40"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 8-Style Interface Theme Selector */}
      <StyleSelectorCard
        currentStyle={settings.uiStyle}
        onSelectStyle={(uiStyle) => onUpdateSettings({ uiStyle })}
      />

      {/* Live Device State Panel */}
      <section className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Estado del dispositivo
          </h3>
          <button
            type="button"
            onClick={() => onUpdateDeviceState({ darkMode: !deviceState.darkMode })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg glass-surface-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10 transition-colors"
          >
            {deviceState.darkMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>{deviceState.darkMode ? 'Tema oscuro' : 'Tema claro'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onUpdateDeviceState({ wifi: !deviceState.wifi })}
            className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
              deviceState.wifi
                ? 'bg-blue-500/15 border-blue-400/50 text-blue-950 dark:text-blue-100'
                : 'glass-surface-subtle text-slate-600 dark:text-slate-400'
            }`}
          >
            <Wifi className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">Wi-Fi</div>
              <div className="text-[11px] opacity-80">{deviceState.wifi ? 'Activado' : 'Desactivado'}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdateDeviceState({ bluetooth: !deviceState.bluetooth })}
            className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
              deviceState.bluetooth
                ? 'bg-blue-500/15 border-blue-400/50 text-blue-950 dark:text-blue-100'
                : 'glass-surface-subtle text-slate-600 dark:text-slate-400'
            }`}
          >
            <Bluetooth className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">Bluetooth</div>
              <div className="text-[11px] opacity-80">
                {deviceState.bluetooth ? 'Conectado' : 'Desactivado'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdateDeviceState({ dnd: !deviceState.dnd })}
            className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
              deviceState.dnd
                ? 'bg-indigo-500/15 border-indigo-400/50 text-indigo-950 dark:text-indigo-100'
                : 'glass-surface-subtle text-slate-600 dark:text-slate-400'
            }`}
          >
            <Moon className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">No molestar</div>
              <div className="text-[11px] opacity-80">{deviceState.dnd ? 'Silenciado' : 'Normal'}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdateDeviceState({ batterySaver: !deviceState.batterySaver })}
            className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
              deviceState.batterySaver
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-950 dark:text-emerald-100'
                : 'glass-surface-subtle text-slate-600 dark:text-slate-400'
            }`}
          >
            <BatteryCharging className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">Ahorro</div>
              <div className="text-[11px] opacity-80">
                {deviceState.batterySaver ? 'Activo' : 'Desactivado'}
              </div>
            </div>
          </button>
        </div>

        <div className="space-y-3 pt-1">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
                <Sun className="w-3.5 h-3.5" />
                Brillo
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                {deviceState.brightness}%
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              value={deviceState.brightness}
              onChange={(e) => onUpdateDeviceState({ brightness: Number(e.target.value) })}
              aria-label="Brillo de pantalla"
              className="w-full accent-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
                {deviceState.volume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                Volumen multimedia
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                {deviceState.volume}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={deviceState.volume}
              onChange={(e) => onUpdateDeviceState({ volume: Number(e.target.value) })}
              aria-label="Volumen multimedia"
              className="w-full accent-blue-600"
            />
          </div>
        </div>
      </section>
    </aside>
  );
}
