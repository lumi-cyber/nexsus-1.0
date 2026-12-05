import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  ArrowRight,
  Check,
  Cloud,
  Download,
  ExternalLink,
  Laptop,
  Layers,
  Mic,
  Palette,
  Pencil,
  Play,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  DEFAULT_APPS,
  DEFAULT_DEVICE_STATE,
  DEFAULT_MODES,
  DEFAULT_ROUTINES,
  DEFAULT_SETTINGS,
  EXECUTION_METHOD_META,
  GESTURE_OPTIONS,
  UI_STYLES,
} from './data/defaults';
import {
  ActionType,
  ActiveTimer,
  AppCategory,
  AppItem,
  DeviceState,
  ExecutionLog,
  ExecutionMethod,
  GestureType,
  InterpretResponse,
  ModeItem,
  NexusSettings,
  RoutineAction,
  RoutineItem,
} from './types/nexus';
import {
  applyActionsToDeviceState,
  formatAppVoiceCommand,
  mapAiActionsToRoutineActions,
  matchCommandLocally,
  playTimerChime,
  speakNexusReply,
} from './utils/nexusEngine';
import { NavTab, TopBar } from './components/TopBar';
import { IconGlyph } from './components/IconGlyph';
import { VoiceConsole } from './components/VoiceConsole';
import { RoutineModal } from './components/RoutineModal';
import { AddAppModal } from './components/AddAppModal';
import { OfflineMusicPlayer } from './components/OfflineMusicPlayer';
import {
  executeConfirmedMutation,
  PendingWorkspaceMutation,
  WorkspaceHub,
} from './components/WorkspaceHub';
import { FloatingBubble } from './components/FloatingBubble';
import { ScreenOffMode } from './components/ScreenOffMode';
import { googleSignIn, googleSignOut, initGoogleAuth } from './services/googleAuth';
import {
  addLocalAudioFiles,
  ensureSeedTracksAndList,
  OfflineTrack,
  removeOfflineTrack,
} from './services/offlineMusicDb';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { useDevicePlatform } from './hooks/useDevicePlatform';
import { getDeviceAppUrl } from './utils/deviceLinks';
import { InstallAppModal } from './components/InstallAppModal';
import { NexusLogo } from './components/NexusLogo';
import { apiUrl } from './utils/apiClient';

const STORAGE_KEYS = {
  modes: 'nexus_modes_v2',
  routines: 'nexus_routines_v2',
  apps: 'nexus_apps_v2',
  device: 'nexus_device_v2',
  settings: 'nexus_settings_v2',
  logs: 'nexus_logs_v2',
  avatar: 'nexus_avatar_v1',
  installBannerDismissed: 'nexus_install_banner_dismissed_v1',
};

function loadStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function formatExecutionSummary(
  methods: ExecutionMethod[] = ['manual', 'voice'],
  gestureType?: GestureType,
  automaticRule?: string,
  shortcutKey?: string,
  customRule?: string
): string {
  return methods
    .map((m) => {
      if (m === 'gesture' && gestureType) {
        const gLabel = GESTURE_OPTIONS.find((g) => g.id === gestureType)?.label || gestureType;
        return `Gesto: ${gLabel}`;
      }
      if (m === 'automatic' && automaticRule) {
        return `Auto: ${automaticRule}`;
      }
      if (m === 'custom') {
        if (shortcutKey && shortcutKey !== 'Ninguno') return `Atajo: ${shortcutKey}`;
        if (customRule) return customRule;
      }
      return EXECUTION_METHOD_META[m]?.label || m;
    })
    .join(' · ');
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('modes');
  const [mobileView, setMobileView] = useState<NavTab | 'voice'>('modes');

  const [modes, setModes] = useState<ModeItem[]>(() => loadStored(STORAGE_KEYS.modes, DEFAULT_MODES));
  const [routines, setRoutines] = useState<RoutineItem[]>(() =>
    loadStored(STORAGE_KEYS.routines, DEFAULT_ROUTINES)
  );
  const [apps, setApps] = useState<AppItem[]>(() => loadStored(STORAGE_KEYS.apps, DEFAULT_APPS));
  const [deviceState, setDeviceState] = useState<DeviceState>(() =>
    loadStored(STORAGE_KEYS.device, DEFAULT_DEVICE_STATE)
  );
  const [settings, setSettings] = useState<NexusSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadStored(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
  }));
  const [logs, setLogs] = useState<ExecutionLog[]>(() => loadStored(STORAGE_KEYS.logs, []));
  const [timers, setTimers] = useState<ActiveTimer[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  const [pendingSuggestedRoutine, setPendingSuggestedRoutine] =
    useState<InterpretResponse['suggestedRoutine'] | null>(null);

  // Filters & search
  const [routineFilter, setRoutineFilter] = useState<'all' | 'enabled'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | ExecutionMethod>('all');
  const [routineQuery, setRoutineQuery] = useState('');
  const [appCategory, setAppCategory] = useState<'Todas' | AppCategory>('Todas');

  // Modals & Overlays
  const [modalOpen, setModalOpen] = useState(false);
  const [modalKind, setModalKind] = useState<'routine' | 'mode'>('routine');
  const [editingRoutine, setEditingRoutine] = useState<RoutineItem | null>(null);
  const [editingMode, setEditingMode] = useState<ModeItem | null>(null);
  const [addAppOpen, setAddAppOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<AppItem | null>(null);
  const [screenOffOpen, setScreenOffOpen] = useState(false);
  const [showQuickStyles, setShowQuickStyles] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(STORAGE_KEYS.installBannerDismissed) === '1';
    } catch {
      return false;
    }
  });

  // Avatar photo
  const [avatarPhotoUrl, setAvatarPhotoUrl] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(STORAGE_KEYS.avatar);
    } catch {
      return null;
    }
  });

  // Google Workspace Auth (token stays strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [pendingMutation, setPendingMutation] = useState<PendingWorkspaceMutation | null>(null);
  const [mutationBusy, setMutationBusy] = useState(false);
  const [mutationNotice, setMutationNotice] = useState('');

  // Offline Music Engine (IndexedDB + Persistent HTMLAudio + MediaSession)
  const [offlineTracks, setOfflineTracks] = useState<OfflineTrack[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install: installPWA } = usePWAInstall();
  const { isMobile, isAndroid, isMac, supportsDisplayMedia } = useDevicePlatform();
  const commandInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.modes, JSON.stringify(modes));
  }, [modes]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.routines, JSON.stringify(routines));
  }, [routines]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.apps, JSON.stringify(apps));
  }, [apps]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.device, JSON.stringify(deviceState));
    if (deviceState.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', deviceState.darkMode ? '#070b14' : '#e6edf7');
    }
  }, [deviceState]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    document.documentElement.setAttribute('data-ui-style', settings.uiStyle || 'glass');
  }, [settings]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(logs.slice(0, 40)));
  }, [logs]);

  const handleUpdateAvatarPhoto = useCallback((dataUrl: string | null) => {
    setAvatarPhotoUrl(dataUrl);
    try {
      if (dataUrl) {
        window.localStorage.setItem(STORAGE_KEYS.avatar, dataUrl);
      } else {
        window.localStorage.removeItem(STORAGE_KEYS.avatar);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Init Firebase Google Auth listener & Offline Music DB
  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
      }
    );

    void ensureSeedTracksAndList()
      .then((list) => {
        setOfflineTracks(list);
      })
      .catch(() => {});

    return () => {
      unsub();
    };
  }, []);

  const speakCurrent = useCallback(
    (text: string) => {
      speakNexusReply(text, {
        lang: settings.language,
        enabled: settings.voiceFeedbackEnabled,
        voiceProfileId: settings.voiceProfileId,
        pitch: settings.voicePitch,
        rate: settings.voiceRate,
      });
    },
    [
      settings.language,
      settings.voiceFeedbackEnabled,
      settings.voiceProfileId,
      settings.voicePitch,
      settings.voiceRate,
    ]
  );

  // Countdown timers tick
  useEffect(() => {
    const hasRunning = timers.some((t) => t.running);
    if (!hasRunning) return;

    const interval = window.setInterval(() => {
      setTimers((prev) =>
        prev
          .map((t) => {
            if (!t.running) return t;
            const nextSec = t.remainingSeconds - 1;
            if (nextSec <= 0) {
              playTimerChime();
              speakCurrent(`Temporizador finalizado: ${t.label}`);
              return null;
            }
            return { ...t, remainingSeconds: nextSec };
          })
          .filter((t): t is ActiveTimer => t !== null)
      );
    }, 1000);

    return () => window.clearInterval(interval);
  }, [timers, speakCurrent]);

  const activeMode = useMemo(() => modes.find((m) => m.active), [modes]);
  const currentOfflineTrack = offlineTracks[currentTrackIndex] ?? null;

  // Bind current offline track Blob URL to root audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }

    if (!currentOfflineTrack) {
      audio.removeAttribute('src');
      setAudioCurrentTime(0);
      setAudioDuration(0);
      return;
    }

    const url = URL.createObjectURL(currentOfflineTrack.blob);
    audioUrlRef.current = url;
    audio.src = url;
    audio.load();

    if (isMusicPlaying) {
      void audio.play().catch(() => setIsMusicPlaying(false));
    }

    return () => {
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, [currentOfflineTrack?.id]);

  // Sync play/pause & volume with root audio
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentOfflineTrack) return;
    if (isMusicPlaying) {
      void audio.play().catch(() => setIsMusicPlaying(false));
    } else {
      audio.pause();
    }
  }, [isMusicPlaying, currentOfflineTrack]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = Math.min(1, Math.max(0, deviceState.volume / 100));
    }
  }, [deviceState.volume]);

  const handleNextTrack = useCallback(() => {
    setCurrentTrackIndex((prev) => {
      if (offlineTracks.length === 0) return 0;
      return (prev + 1) % offlineTracks.length;
    });
    setIsMusicPlaying(true);
  }, [offlineTracks.length]);

  const handlePrevTrack = useCallback(() => {
    setCurrentTrackIndex((prev) => {
      if (offlineTracks.length === 0) return 0;
      return (prev - 1 + offlineTracks.length) % offlineTracks.length;
    });
    setIsMusicPlaying(true);
  }, [offlineTracks.length]);

  // Media Session API for Lock-Screen / Screen-Off Controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentOfflineTrack) {
      return;
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentOfflineTrack.title,
        artist: currentOfflineTrack.artist,
        album: 'Nexus Música Sin Conexión',
        artwork: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      });
      navigator.mediaSession.playbackState = isMusicPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => setIsMusicPlaying(true));
      navigator.mediaSession.setActionHandler('pause', () => setIsMusicPlaying(false));
      navigator.mediaSession.setActionHandler('nexttrack', () => handleNextTrack());
      navigator.mediaSession.setActionHandler('previoustrack', () => handlePrevTrack());
    } catch {
      // Ignore MediaSession errors on unsupported browsers
    }
  }, [currentOfflineTrack, isMusicPlaying, handleNextTrack, handlePrevTrack]);

  const handleOfflineMusicCommand = useCallback(
    (action: 'play' | 'pause' | 'next' | 'prev', query?: string) => {
      if (action === 'pause') {
        setIsMusicPlaying(false);
        return;
      }
      if (action === 'next') {
        handleNextTrack();
        return;
      }
      if (action === 'prev') {
        handlePrevTrack();
        return;
      }
      if (query && offlineTracks.length > 0) {
        const q = query.toLowerCase();
        const foundIdx = offlineTracks.findIndex(
          (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
        );
        if (foundIdx >= 0) {
          setCurrentTrackIndex(foundIdx);
        }
      }
      setIsMusicPlaying(true);
    },
    [handleNextTrack, handlePrevTrack, offlineTracks]
  );

  const appendLog = useCallback((entry: Omit<ExecutionLog, 'id' | 'timestamp'>) => {
    const now = new Date().toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setLogs((prev) => [
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        ...entry,
      },
      ...prev.slice(0, 39),
    ]);
  }, []);

  const executeActionList = useCallback(
    (
      actions: RoutineAction[],
      replyText: string,
      matchedName: string,
      commandText: string,
      source: ExecutionLog['source']
    ) => {
      setDeviceState((prevDevice) => {
        const { nextState, openedApps, newTimers, spokenMessages } = applyActionsToDeviceState(
          prevDevice,
          actions,
          apps
        );

        if (newTimers.length > 0) {
          setTimers((prev) => [
            ...prev,
            ...newTimers.map((t, idx) => ({
              id: `timer-${Date.now()}-${idx}`,
              label: t.label,
              totalSeconds: t.minutes * 60,
              remainingSeconds: t.minutes * 60,
              running: true,
            })),
          ]);
        }

        const fullSpeech = [replyText, ...spokenMessages].filter(Boolean).join('. ');
        speakCurrent(fullSpeech);

        appendLog({
          source,
          commandText,
          matchedName,
          summary: fullSpeech || `${actions.length} acciones ejecutadas.`,
          openedApps,
          status: 'success',
        });

        return nextState;
      });
    },
    [apps, appendLog, speakCurrent]
  );

  const activateMode = useCallback(
    (mode: ModeItem, commandText: string, source: ExecutionLog['source']) => {
      setModes((prev) => prev.map((m) => ({ ...m, active: m.id === mode.id })));
      executeActionList(mode.actions, mode.spokenResponse, mode.name, commandText, source);
    },
    [executeActionList]
  );

  const deactivateActiveMode = useCallback(
    (commandText = 'Desactivar modo', source: ExecutionLog['source'] = 'manual') => {
      const current = modes.find((m) => m.active);
      setModes((prev) => prev.map((m) => ({ ...m, active: false })));
      const msg = current ? `${current.name} desactivado.` : 'No había ningún modo activo.';
      speakCurrent(msg);
      appendLog({
        source,
        commandText,
        matchedName: current ? current.name : 'Modo normal',
        summary: msg,
        openedApps: [],
        status: 'success',
      });
    },
    [modes, appendLog, speakCurrent]
  );

  const runRoutine = useCallback(
    (routine: RoutineItem, commandText: string, source: ExecutionLog['source']) => {
      const nowTime = new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setRoutines((prev) =>
        prev.map((r) =>
          r.id === routine.id ? { ...r, runCount: r.runCount + 1, lastRunAt: nowTime } : r
        )
      );
      executeActionList(routine.actions, routine.spokenResponse, routine.name, commandText, source);
    },
    [executeActionList]
  );

  const handleTriggerGesture = useCallback(
    (gesture: GestureType) => {
      const gLabel = GESTURE_OPTIONS.find((g) => g.id === gesture)?.label || gesture;

      const matchedRoutine = routines.find(
        (r) => r.enabled && r.executionMethods?.includes('gesture') && r.gestureType === gesture
      );
      if (matchedRoutine) {
        runRoutine(matchedRoutine, `Gesto: ${gLabel}`, 'gesture');
        return;
      }

      const matchedMode = modes.find(
        (m) => m.executionMethods?.includes('gesture') && m.gestureType === gesture
      );
      if (matchedMode) {
        activateMode(matchedMode, `Gesto: ${gLabel}`, 'gesture');
        return;
      }

      appendLog({
        source: 'gesture',
        commandText: `Gesto: ${gLabel}`,
        matchedName: 'Sin acción asignada',
        summary: `No hay ningún modo o rutina configurado para el gesto "${gLabel}".`,
        openedApps: [],
        status: 'unmatched',
      });
    },
    [routines, modes, runRoutine, activateMode, appendLog]
  );

  // Keyboard shortcut listener for "Personalizada / Específica"
  const shortcutsRef = useRef({ modes, routines, activateMode, runRoutine });
  useEffect(() => {
    shortcutsRef.current = { modes, routines, activateMode, runRoutine };
  }, [modes, routines, activateMode, runRoutine]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileView('voice');
        window.setTimeout(() => commandInputRef.current?.focus(), 0);
        return;
      }

      if (e.key === 'Escape') {
        if (installModalOpen) {
          setInstallModalOpen(false);
          return;
        }
        if (pendingMutation) {
          setPendingMutation(null);
          return;
        }
        if (addAppOpen) {
          setAddAppOpen(false);
          setEditingApp(null);
          return;
        }
        if (modalOpen) {
          setModalOpen(false);
          return;
        }
      }

      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const keyName = e.key.toUpperCase();
      const combo = `Alt+${keyName}`;

      const { modes: mList, routines: rList, activateMode: actMode, runRoutine: execRoutine } =
        shortcutsRef.current;

      const foundRoutine = rList.find(
        (r) =>
          r.enabled &&
          r.executionMethods?.includes('custom') &&
          r.shortcutKey?.toUpperCase() === combo
      );
      if (foundRoutine) {
        e.preventDefault();
        execRoutine(foundRoutine, `Atajo ${combo}`, 'custom');
        return;
      }

      const foundMode = mList.find(
        (m) => m.executionMethods?.includes('custom') && m.shortcutKey?.toUpperCase() === combo
      );
      if (foundMode) {
        e.preventDefault();
        actMode(foundMode, `Atajo ${combo}`, 'custom');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [installModalOpen, pendingMutation, addAppOpen, modalOpen]);

  const handleVoiceOrTextCommand = async (
    rawText: string,
    source: 'voice' | 'manual',
    fromContinuous: boolean
  ) => {
    setPendingSuggestedRoutine(null);

    const local = matchCommandLocally(
      rawText,
      settings.wakeWord,
      modes,
      routines,
      apps,
      fromContinuous
    );

    if (local.kind === 'ui_style' && local.uiStyle) {
      setSettings((prev) => ({ ...prev, uiStyle: local.uiStyle! }));
      const reply = local.spokenReply || 'Estilo de interfaz actualizado.';
      speakCurrent(reply);
      appendLog({
        source,
        commandText: rawText,
        matchedName: 'Estilo visual',
        summary: reply,
        openedApps: [],
        status: 'success',
      });
      return;
    }

    if (local.kind === 'screen_off') {
      setScreenOffOpen(true);
      const reply = local.spokenReply || 'Activando modo pantalla apagada.';
      speakCurrent(reply);
      appendLog({
        source,
        commandText: rawText,
        matchedName: 'Pantalla apagada',
        summary: reply,
        openedApps: [],
        status: 'success',
      });
      return;
    }

    if (local.kind === 'offline_music' && local.musicCommand) {
      handleOfflineMusicCommand(local.musicCommand.action, local.musicCommand.query);
      const reply = local.spokenReply || 'Controlando música descargada sin conexión.';
      speakCurrent(reply);
      appendLog({
        source,
        commandText: rawText,
        matchedName: 'Música offline',
        summary: reply,
        openedApps: [],
        status: 'success',
      });
      return;
    }

    if (local.kind === 'mode_activate' && local.mode) {
      activateMode(local.mode, rawText, source);
      return;
    }

    if (local.kind === 'mode_deactivate') {
      deactivateActiveMode(rawText, source);
      return;
    }

    if (local.kind === 'routine' && local.routine) {
      runRoutine(local.routine, rawText, source);
      return;
    }

    if (local.kind === 'ad_hoc' && local.actions) {
      executeActionList(
        local.actions,
        local.spokenReply || 'Acción ejecutada.',
        'Comando directo',
        rawText,
        source
      );
      return;
    }

    if (fromContinuous && settings.wakeWord.trim()) {
      const normalizedWake = settings.wakeWord.toLowerCase();
      if (!rawText.toLowerCase().includes(normalizedWake)) {
        return;
      }
    }

    if (!isOnline) {
      const offlineMsg =
        'Estás sin internet. Puedo abrir aplicaciones locales, activar modos, controlar el dispositivo o reproducir tu música descargada.';
      speakCurrent(offlineMsg);
      appendLog({
        source,
        commandText: rawText,
        matchedName: 'Modo sin conexión',
        summary: offlineMsg,
        openedApps: [],
        status: 'unmatched',
      });
      return;
    }

    setIsProcessing(true);
    try {
      const res = await fetch(apiUrl('/api/nexus/interpret'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: rawText,
          wakeWord: settings.wakeWord,
          modes: modes.map((m) => ({
            id: m.id,
            name: m.name,
            voiceCommand: m.voiceCommand,
            description: m.description,
          })),
          routines: routines.map((r) => ({
            id: r.id,
            name: r.name,
            voiceCommand: r.voiceCommand,
            enabled: r.enabled,
          })),
          apps: apps.map((a) => ({
            id: a.id,
            name: a.name,
            category: a.category,
            keywords: a.keywords,
          })),
        }),
      });

      const data = (await res.json()) as InterpretResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo interpretar el comando.');
      }

      if (data.intent === 'activate_mode' && data.targetId) {
        const foundMode = modes.find((m) => m.id === data.targetId);
        if (foundMode) {
          activateMode(foundMode, rawText, 'ai');
          return;
        }
      }

      if (data.intent === 'deactivate_mode') {
        deactivateActiveMode(rawText, 'ai');
        return;
      }

      if (data.intent === 'run_routine' && data.targetId) {
        const foundRoutine = routines.find((r) => r.id === data.targetId);
        if (foundRoutine) {
          runRoutine(foundRoutine, rawText, 'ai');
          return;
        }
      }

      if (data.intent === 'ad_hoc_actions' && data.adHocActions && data.adHocActions.length > 0) {
        const mapped = mapAiActionsToRoutineActions(data.adHocActions, apps);
        executeActionList(mapped, data.spokenReply, 'Comando inteligente', rawText, 'ai');
        return;
      }

      if (data.intent === 'create_routine' && data.suggestedRoutine) {
        setPendingSuggestedRoutine(data.suggestedRoutine);
        speakCurrent(data.spokenReply);
        appendLog({
          source: 'ai',
          commandText: rawText,
          matchedName: 'Propuesta de rutina',
          summary: data.spokenReply,
          openedApps: [],
          status: 'success',
        });
        return;
      }

      const fallbackReply =
        data.spokenReply || 'No reconocí ese comando. Puedes crear una rutina para él.';
      speakCurrent(fallbackReply);
      appendLog({
        source: 'ai',
        commandText: rawText,
        matchedName: 'Sin coincidencia',
        summary: fallbackReply,
        openedApps: [],
        status: 'unmatched',
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se encontró una rutina para ese comando. Crea una nueva rutina para asociarlo.';
      appendLog({
        source,
        commandText: rawText,
        matchedName: 'Sin coincidencia',
        summary: msg,
        openedApps: [],
        status: 'unmatched',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveRoutine = (routine: RoutineItem) => {
    setRoutines((prev) => {
      const exists = prev.some((r) => r.id === routine.id);
      return exists ? prev.map((r) => (r.id === routine.id ? routine : r)) : [routine, ...prev];
    });
  };

  const handleSaveMode = (mode: ModeItem) => {
    setModes((prev) => {
      const exists = prev.some((m) => m.id === mode.id);
      return exists ? prev.map((m) => (m.id === mode.id ? mode : m)) : [...prev, mode];
    });
  };

  const handleSaveApp = (savedApp: AppItem) => {
    setApps((prev) => {
      const exists = prev.some((a) => a.id === savedApp.id);
      return exists ? prev.map((a) => (a.id === savedApp.id ? savedApp : a)) : [savedApp, ...prev];
    });
  };

  const handleAcceptSuggestedRoutine = () => {
    if (!pendingSuggestedRoutine) return;
    const newRoutine: RoutineItem = {
      id: `routine-${Date.now()}`,
      name: pendingSuggestedRoutine.name,
      enabled: true,
      triggerType: 'voice',
      voiceCommand: pendingSuggestedRoutine.voiceCommand,
      aliases: [],
      spokenResponse: pendingSuggestedRoutine.spokenResponse,
      executionMethods: ['voice', 'manual'],
      actions: mapAiActionsToRoutineActions(pendingSuggestedRoutine.actions, apps),
      runCount: 0,
    };
    setRoutines((prev) => [newRoutine, ...prev]);
    setPendingSuggestedRoutine(null);
    setActiveTab('routines');
    setMobileView('routines');
  };

  const handleGoogleSignIn = async () => {
    try {
      const { user, accessToken: token } = await googleSignIn();
      setGoogleUser(user);
      setAccessToken(token);
      setMutationNotice('');
    } catch (err) {
      setMutationNotice(
        err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.'
      );
    }
  };

  const handleConfirmPendingMutation = async () => {
    if (!pendingMutation) return;
    if (!accessToken) {
      setMutationNotice('Conecta tu cuenta de Google primero para ejecutar esta acción.');
      return;
    }
    setMutationBusy(true);
    try {
      const msg = await executeConfirmedMutation(accessToken, pendingMutation);
      setMutationNotice(msg);
      speakCurrent(msg);
      appendLog({
        source: 'ai',
        commandText: pendingMutation.type,
        matchedName: 'Google Workspace',
        summary: msg,
        openedApps: [],
        status: 'success',
      });
      setPendingMutation(null);
    } catch (err) {
      setMutationNotice(
        err instanceof Error ? err.message : 'Error al ejecutar en Google Workspace.'
      );
    } finally {
      setMutationBusy(false);
    }
  };

  const handleAssistantQuery = async (params: {
    message: string;
    history: Array<{ role: 'user' | 'model'; text: string }>;
    screenImageBase64?: string;
  }): Promise<{ reply: string; groundingLinks?: Array<{ title: string; uri: string }> }> => {
    if (!isOnline) {
      const local = matchCommandLocally(
        params.message,
        settings.wakeWord,
        modes,
        routines,
        apps,
        false
      );
      if (local.kind === 'ui_style' && local.uiStyle) {
        setSettings((prev) => ({ ...prev, uiStyle: local.uiStyle! }));
        const r = local.spokenReply || 'Estilo de interfaz actualizado.';
        speakCurrent(r);
        return { reply: r };
      }
      if (local.kind === 'screen_off') {
        setScreenOffOpen(true);
        const r = local.spokenReply || 'Activando modo pantalla apagada.';
        speakCurrent(r);
        return { reply: r };
      }
      if (local.kind === 'offline_music' && local.musicCommand) {
        handleOfflineMusicCommand(local.musicCommand.action, local.musicCommand.query);
        const r = local.spokenReply || 'Controlando música descargada.';
        speakCurrent(r);
        return { reply: r };
      }
      if (local.kind === 'mode_activate' && local.mode) {
        activateMode(local.mode, params.message, 'voice');
        return { reply: local.mode.spokenResponse };
      }
      if (local.kind === 'mode_deactivate') {
        deactivateActiveMode(params.message, 'voice');
        return { reply: local.spokenReply || 'Modo desactivado.' };
      }
      if (local.kind === 'routine' && local.routine) {
        runRoutine(local.routine, params.message, 'voice');
        return { reply: local.routine.spokenResponse };
      }
      if (local.kind === 'ad_hoc' && local.actions) {
        executeActionList(
          local.actions,
          local.spokenReply || 'Acción ejecutada.',
          'Comando offline',
          params.message,
          'voice'
        );
        return { reply: local.spokenReply || 'Listo.' };
      }
      return {
        reply:
          'Sin conexión a internet solo puedo ejecutar comandos locales: abrir aplicaciones, activar modos, ajustar el dispositivo o reproducir tus canciones descargadas.',
      };
    }

    const screenSummary = [
      `Pestaña visible: ${activeTab}`,
      activeMode ? `Modo activo: ${activeMode.name}` : 'Sin modo activo',
      currentOfflineTrack
        ? `Canción local seleccionada: ${currentOfflineTrack.title} (${isMusicPlaying ? 'reproduciendo' : 'en pausa'})`
        : 'Sin música reproduciéndose',
      `WiFi:${deviceState.wifi ? 'ON' : 'OFF'} BT:${deviceState.bluetooth ? 'ON' : 'OFF'} DND:${deviceState.dnd ? 'ON' : 'OFF'} Brillo:${deviceState.brightness}% Vol:${deviceState.volume}%`,
    ].join(' | ');

    const res = await fetch(apiUrl('/api/nexus/assistant'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({
        message: params.message,
        history: params.history,
        screenContext: screenSummary,
        screenImageBase64: params.screenImageBase64,
        nexusContext: {
          wakeWord: settings.wakeWord,
          hasGoogleAuth: Boolean(accessToken),
          activeModeName: activeMode?.name,
          deviceState,
          modes: modes.map((m) => ({ id: m.id, name: m.name })),
          routines: routines.map((r) => ({ id: r.id, name: r.name })),
          apps: apps.map((a) => ({ id: a.id, name: a.name, category: a.category })),
          offlineTracks: offlineTracks.map((t) => ({ id: t.id, title: t.title, artist: t.artist })),
        },
      }),
    });

    const data = (await res.json()) as {
      reply?: string;
      error?: string;
      clientActions?: Array<{ name: string; args: Record<string, unknown> }>;
      pendingMutations?: PendingWorkspaceMutation[];
      groundingLinks?: Array<{ title: string; uri: string }>;
    };

    if (!res.ok) {
      throw new Error(data.error || 'Error al consultar el asistente.');
    }

    // Execute returned client-side actions
    if (data.clientActions && data.clientActions.length > 0) {
      const builtActions: RoutineAction[] = [];
      for (const act of data.clientActions) {
        if (act.name === 'nexus_control_device') {
          const actionType = String(act.args.actionType || '');
          const label = String(act.args.label || actionType);
          if (actionType === 'play_offline_music') {
            handleOfflineMusicCommand('play', act.args.label ? String(act.args.label) : undefined);
          } else if (actionType === 'pause_offline_music') {
            handleOfflineMusicCommand('pause');
          } else if (actionType === 'next_offline_track') {
            handleOfflineMusicCommand('next');
          } else {
            const matchedApp = act.args.appId
              ? apps.find((a) => a.id === act.args.appId)
              : undefined;
            builtActions.push({
              id: `gem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              type: actionType as ActionType,
              label,
              params: {
                appId: matchedApp?.id ?? (act.args.appId ? String(act.args.appId) : undefined),
                appName: matchedApp?.name,
                url: matchedApp?.url ?? (act.args.url ? String(act.args.url) : undefined),
                enabled: typeof act.args.enabled === 'boolean' ? act.args.enabled : undefined,
                level: typeof act.args.level === 'number' ? act.args.level : undefined,
                minutes: typeof act.args.minutes === 'number' ? act.args.minutes : undefined,
                message: label,
              },
            });
          }
        } else if (act.name === 'nexus_run_mode_or_routine') {
          const kind = String(act.args.kind || '');
          const targetId = String(act.args.targetId || '');
          if (kind === 'deactivate_mode') {
            deactivateActiveMode(params.message, 'ai');
          } else if (kind === 'mode') {
            const m = modes.find((item) => item.id === targetId);
            if (m) activateMode(m, params.message, 'ai');
          } else if (kind === 'routine') {
            const r = routines.find((item) => item.id === targetId);
            if (r) runRoutine(r, params.message, 'ai');
          }
        }
      }

      if (builtActions.length > 0) {
        executeActionList(builtActions, '', 'Asistente Gemini', params.message, 'ai');
      }
    }

    if (data.pendingMutations && data.pendingMutations.length > 0) {
      setPendingMutation(data.pendingMutations[0]);
    }

    const replyText = data.reply || 'Listo.';
    speakCurrent(replyText);

    return {
      reply: replyText,
      groundingLinks: data.groundingLinks,
    };
  };

  const filteredRoutines = useMemo(() => {
    return routines.filter((r) => {
      if (routineFilter === 'enabled' && !r.enabled) return false;
      if (methodFilter !== 'all') {
        const methods = r.executionMethods ?? ['manual', 'voice'];
        if (!methods.includes(methodFilter)) return false;
      }
      if (routineQuery.trim()) {
        const q = routineQuery.toLowerCase();
        return (
          r.name.toLowerCase().includes(q) ||
          r.voiceCommand.toLowerCase().includes(q) ||
          r.actions.some((a) => a.label.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [routines, routineFilter, methodFilter, routineQuery]);

  const filteredApps = useMemo(() => {
    if (appCategory === 'Todas') return apps;
    return apps.filter((a) => a.category === appCategory);
  }, [apps, appCategory]);

  const quickSuggestions = useMemo(() => {
    const firstMode = modes[0]?.voiceCommand || `${settings.wakeWord || 'Nexus'}, modo trabajo`;
    const firstRoutine = routines[2]?.voiceCommand || 'Pon música';
    const firstApp = apps[1] ? formatAppVoiceCommand(apps[1], settings) : 'Abre YouTube';
    return [firstMode, firstRoutine, firstApp];
  }, [modes, routines, apps, settings]);

  const currentTab: NavTab = activeTab;
  const brightnessFilter = 0.65 + (deviceState.brightness / 100) * 0.35;

  const handleSelectNav = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileView(tab);
  };

  const sourceLabel = (source: ExecutionLog['source']) => {
    switch (source) {
      case 'voice':
        return 'Por voz';
      case 'ai':
        return 'Asistente IA';
      case 'gesture':
        return 'Por gesto';
      case 'automatic':
        return 'Automática';
      case 'custom':
        return 'Personalizada';
      default:
        return 'Manual';
    }
  };

  return (
    <div
      className="min-h-dvh nexus-canvas text-slate-900 dark:text-slate-100 transition-colors duration-200 pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-10"
      style={{ filter: `brightness(${brightnessFilter.toFixed(2)})` }}
    >
      <TopBar
        activeTab={currentTab}
        onSelectTab={handleSelectNav}
        onCreateRoutine={() => {
          setModalKind('routine');
          setEditingRoutine(null);
          setEditingMode(null);
          setModalOpen(true);
        }}
        showInstallButton={!isInstalled}
        onOpenInstallModal={() => setInstallModalOpen(true)}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6">
        {!isInstalled && !installBannerDismissed && (
          <section
            aria-label="Descargar Nexus para celular o computadora"
            className="rounded-2xl glass-panel-active p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <NexusLogo className="w-10 h-10 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                  Descarga Nexus (.APK Android o app para PC)
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Obtén el archivo .APK compilado vía GitHub Releases para celular o instálala en iPhone, Windows y Mac.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => void installPWA()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Instalar ahora</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap ${
                  isInstallable
                    ? 'glass-surface-subtle text-slate-800 dark:text-slate-100 hover:bg-white/80 dark:hover:bg-white/10'
                    : 'bg-blue-600 hover:bg-blue-700 text-white font-semibold'
                }`}
              >
                {isMobile ? (
                  <Smartphone className="w-3.5 h-3.5" />
                ) : (
                  <Laptop className="w-3.5 h-3.5" />
                )}
                <span>{isInstallable ? 'Descargar .APK / PC' : 'Descargar .APK / Celular / PC'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInstallBannerDismissed(true);
                  try {
                    window.localStorage.setItem(STORAGE_KEYS.installBannerDismissed, '1');
                  } catch {
                    // Ignore storage quota errors
                  }
                }}
                aria-label="Ocultar aviso de descarga"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Primary Left Workspace */}
          <div
            className={`lg:col-span-7 xl:col-span-8 space-y-6 ${
              mobileView === 'voice' ? 'hidden lg:block' : 'block'
            }`}
          >
            {/* MODES VIEW */}
            {currentTab === 'modes' && (
              <section className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                      Modos del dispositivo
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
                      Activa un modo de forma manual, por voz con tu frase libre, por gesto, automática o con un atajo específico.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowQuickStyles((v) => !v)}
                      aria-expanded={showQuickStyles}
                      className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] text-sm font-medium text-slate-800 dark:text-slate-100 glass-panel hover:bg-white/85 dark:hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap shrink-0"
                    >
                      <Palette className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>
                        {UI_STYLES.find((s) => s.id === settings.uiStyle)?.name || 'Glassmorfismo'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setModalKind('mode');
                        setEditingMode(null);
                        setEditingRoutine(null);
                        setModalOpen(true);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium text-slate-800 dark:text-slate-100 glass-panel hover:bg-white/85 dark:hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Nuevo modo</span>
                    </button>
                  </div>
                </div>

                {showQuickStyles && (
                  <div className="rounded-2xl glass-panel p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Elige uno de los 8 estilos de interfaz
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {UI_STYLES.find((s) => s.id === settings.uiStyle)?.description}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {UI_STYLES.map((st) => {
                        const selected = settings.uiStyle === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setSettings((prev) => ({ ...prev, uiStyle: st.id }))}
                            className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-left transition-colors truncate ${
                              selected
                                ? 'bg-blue-600 text-white'
                                : 'glass-surface-subtle text-slate-800 dark:text-slate-100 hover:bg-white/80 dark:hover:bg-white/10'
                            }`}
                          >
                            {st.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div
                  className={
                    settings.uiStyle === 'bento'
                      ? 'grid grid-cols-1 sm:grid-cols-6 gap-4'
                      : 'grid grid-cols-1 sm:grid-cols-2 gap-4'
                  }
                >
                  {modes.map((mode, idx) => {
                    const bentoSpan =
                      settings.uiStyle === 'bento'
                        ? (
                            [
                              'sm:col-span-4',
                              'sm:col-span-2',
                              'sm:col-span-2',
                              'sm:col-span-4',
                              'sm:col-span-6',
                            ][idx % 5] ?? 'sm:col-span-3'
                          )
                        : '';
                    return (
                      <article
                        key={mode.id}
                        className={`rounded-2xl p-5 transition-all flex flex-col justify-between gap-4 ${bentoSpan} ${
                          mode.active ? 'glass-panel-active' : 'glass-panel'
                        }`}
                      >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
                              style={{ backgroundColor: mode.accentColor }}
                            >
                              <IconGlyph iconKey={mode.iconKey} className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                                {mode.name}
                              </h2>
                              <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                                {mode.active ? 'Activo ahora' : mode.scheduleText}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setModalKind('mode');
                              setEditingMode(mode);
                              setEditingRoutine(null);
                              setModalOpen(true);
                            }}
                            aria-label={`Editar ${mode.name}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 shrink-0"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </div>

                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                          {mode.description}
                        </p>

                        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            {mode.executionMethods?.includes('voice') && (
                              <>
                                <span className="font-mono text-slate-800 dark:text-slate-200">
                                  “{mode.voiceCommand}”
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span className="tabular-nums">
                              {mode.actions.length} {mode.actions.length === 1 ? 'acción' : 'acciones'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatExecutionSummary(
                              mode.executionMethods,
                              mode.gestureType,
                              mode.automaticRule,
                              mode.shortcutKey,
                              mode.customRule
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3">
                        <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {mode.actions
                            .slice(0, 2)
                            .map((a) => a.label)
                            .join(' · ')}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            mode.active
                              ? deactivateActiveMode(`Desactivar ${mode.name}`, 'manual')
                              : activateMode(mode, mode.voiceCommand, 'manual')
                          }
                          className={`px-4 py-2 min-h-[40px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                            mode.active
                              ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900'
                              : 'bg-blue-600 text-white hover:bg-blue-700'
                          }`}
                        >
                          {mode.active ? 'Desactivar' : 'Activar'}
                        </button>
                      </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ROUTINES VIEW */}
            {currentTab === 'routines' && (
              <section className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                      Rutinas personalizadas
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
                      Automatizaciones “Si → Entonces” configurables como manual, por voz, automática, por gesto o específica.
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 glass-surface-subtle rounded-xl self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setRoutineFilter('all')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        routineFilter === 'all'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Todas ({routines.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoutineFilter('enabled')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        routineFilter === 'enabled'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Activas ({routines.filter((r) => r.enabled).length})
                    </button>
                  </div>
                </div>

                {/* Method filter bar */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setMethodFilter('all')}
                    className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                      methodFilter === 'all'
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'glass-panel text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
                    }`}
                  >
                    Todos los métodos
                  </button>
                  {(['manual', 'voice', 'automatic', 'gesture', 'custom'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethodFilter(m)}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                        methodFilter === m
                          ? 'bg-slate-900 text-white dark:bg-blue-600'
                          : 'glass-panel text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
                      }`}
                    >
                      {EXECUTION_METHOD_META[m].label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={routineQuery}
                    onChange={(e) => setRoutineQuery(e.target.value)}
                    placeholder="Buscar rutina por nombre, frase de activación o acción..."
                    className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-sm rounded-xl glass-panel text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {filteredRoutines.length === 0 ? (
                  <div className="rounded-2xl glass-panel p-8 text-center space-y-3">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      No hay rutinas que coincidan con tu búsqueda o filtro.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setModalKind('routine');
                        setEditingRoutine(null);
                        setModalOpen(true);
                      }}
                      className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
                    >
                      Crear nueva rutina
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredRoutines.map((routine) => (
                      <article
                        key={routine.id}
                        className={`rounded-2xl glass-panel p-5 transition-opacity space-y-4 ${
                          routine.enabled ? 'opacity-100' : 'opacity-70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="space-y-1 min-w-0">
                            <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                              {routine.name}
                            </h2>
                            <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span>{routine.enabled ? 'Habilitada' : 'Pausada'}</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{routine.runCount} ejecuciones</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {formatExecutionSummary(
                                  routine.executionMethods,
                                  routine.gestureType,
                                  routine.automaticRule || routine.secondaryCondition,
                                  routine.shortcutKey,
                                  routine.customRule
                                )}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => runRoutine(routine, routine.voiceCommand, 'manual')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>Ejecutar</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setRoutines((prev) =>
                                  prev.map((r) =>
                                    r.id === routine.id ? { ...r, enabled: !r.enabled } : r
                                  )
                                )
                              }
                              aria-label={routine.enabled ? 'Pausar rutina' : 'Activar rutina'}
                              className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                                routine.enabled
                                  ? 'glass-surface-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
                                  : 'border-blue-600 text-blue-600 dark:text-blue-400 hover:bg-blue-50/70 dark:hover:bg-blue-950/30'
                              }`}
                            >
                              {routine.enabled ? 'Pausar' : 'Activar'}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setModalKind('routine');
                                setEditingRoutine(routine);
                                setEditingMode(null);
                                setModalOpen(true);
                              }}
                              aria-label={`Editar ${routine.name}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-white/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setRoutines((prev) => prev.filter((r) => r.id !== routine.id))
                              }
                              aria-label={`Eliminar ${routine.name}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50/70 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Si -> Entonces visual flow */}
                        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                          <div className="md:col-span-5">
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Activador principal
                            </div>
                            <div className="text-sm font-mono font-medium text-slate-900 dark:text-white">
                              “{routine.voiceCommand}”
                            </div>
                          </div>

                          <div className="hidden md:flex md:col-span-1 items-center justify-center pt-3 text-slate-400">
                            <ArrowRight className="w-4 h-4" />
                          </div>

                          <div className="md:col-span-6">
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Entonces ejecuta
                            </div>
                            <div className="text-sm text-slate-800 dark:text-slate-200">
                              {routine.actions.map((a) => a.label).join(' · ')}
                            </div>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* APPS & OFFLINE MUSIC VIEW */}
            {currentTab === 'apps' && (
              <section className="space-y-6">
                <OfflineMusicPlayer
                  tracks={offlineTracks}
                  currentTrackIndex={currentTrackIndex}
                  isPlaying={isMusicPlaying}
                  currentTime={audioCurrentTime}
                  duration={audioDuration}
                  isOnline={isOnline}
                  onSelectTrack={(idx, autoPlay = true) => {
                    setCurrentTrackIndex(idx);
                    setIsMusicPlaying(autoPlay);
                  }}
                  onTogglePlay={() => setIsMusicPlaying((p) => !p)}
                  onNext={handleNextTrack}
                  onPrev={handlePrevTrack}
                  onSeek={(sec) => {
                    if (audioRef.current) {
                      audioRef.current.currentTime = sec;
                    }
                    setAudioCurrentTime(sec);
                  }}
                  onImportFiles={async (files) => {
                    const updated = await addLocalAudioFiles(files);
                    setOfflineTracks(updated);
                    setCurrentTrackIndex(0);
                    setIsMusicPlaying(true);
                  }}
                  onDeleteTrack={async (id) => {
                    const updated = await removeOfflineTrack(id);
                    setOfflineTracks(updated);
                    setCurrentTrackIndex(0);
                    setIsMusicPlaying(false);
                  }}
                />

                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                        Aplicaciones (Disponibles sin internet)
                      </h1>
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
                        Lanza apps por voz o personaliza sus frases de activación incluso cuando estés sin conexión.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingApp(null);
                        setAddAppOpen(true);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium text-slate-800 dark:text-slate-100 glass-panel hover:bg-white/85 dark:hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Añadir app</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {(
                      [
                        'Todas',
                        'Música',
                        'Productividad',
                        'Navegación',
                        'Comunicación',
                        'Entretenimiento',
                        'Utilidades',
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setAppCategory(cat)}
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                          appCategory === cat
                            ? 'bg-slate-900 text-white dark:bg-blue-600'
                            : 'glass-panel text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div
                    className={
                      settings.uiStyle === 'bento'
                        ? 'grid grid-cols-1 sm:grid-cols-6 gap-4'
                        : 'grid grid-cols-1 sm:grid-cols-2 gap-4'
                    }
                  >
                    {filteredApps.map((app, idx) => {
                      const phrase = formatAppVoiceCommand(app, settings);
                      const bentoSpan =
                        settings.uiStyle === 'bento'
                          ? (
                              [
                                'sm:col-span-4',
                                'sm:col-span-2',
                                'sm:col-span-3',
                                'sm:col-span-3',
                                'sm:col-span-2',
                                'sm:col-span-4',
                              ][idx % 6] ?? 'sm:col-span-3'
                            )
                          : '';
                      return (
                        <article
                          key={app.id}
                          className={`rounded-2xl glass-panel p-4 flex flex-col justify-between gap-4 ${bentoSpan}`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
                                style={{ backgroundColor: app.accentHex }}
                              >
                                <IconGlyph iconKey={app.iconKey} className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                                  {app.name}
                                </h2>
                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  {app.category}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingApp(app);
                                  setAddAppOpen(true);
                                }}
                                aria-label={`Personalizar frase de ${app.name}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {app.custom && (
                                <button
                                  type="button"
                                  onClick={() => setApps((prev) => prev.filter((a) => a.id !== app.id))}
                                  aria-label={`Eliminar ${app.name}`}
                                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50/70 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          <p className="text-xs text-slate-600 dark:text-slate-300">{app.description}</p>

                          <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => void handleVoiceOrTextCommand(phrase, 'manual', false)}
                              className="text-xs font-mono text-blue-600 dark:text-blue-400 hover:underline truncate text-left"
                            >
                              “{phrase}”
                            </button>

                            <a
                              href={getDeviceAppUrl(app, isMobile)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-800 dark:text-slate-100 glass-surface-subtle hover:bg-white/85 dark:hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap shrink-0"
                            >
                              <span>Abrir</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* GOOGLE WORKSPACE & GEMINI HUB */}
            {currentTab === 'workspace' && (
              <section className="space-y-5">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                    Google Workspace y Gemini nativo
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
                    Conecta tus aplicaciones de Google y pídele ayuda directa a la burbuja de Nexus con herramientas nativas de Gemini, búsqueda web y lectura de pantalla.
                  </p>
                </div>

                {mutationNotice && (
                  <div className="px-4 py-3 rounded-xl glass-panel-active text-xs text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2">
                    <span>{mutationNotice}</span>
                    <button
                      type="button"
                      onClick={() => setMutationNotice('')}
                      className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      aria-label="Cerrar aviso"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <WorkspaceHub
                  googleUser={googleUser}
                  accessToken={accessToken}
                  onSignIn={handleGoogleSignIn}
                  onSignOut={async () => {
                    await googleSignOut();
                    setGoogleUser(null);
                    setAccessToken(null);
                  }}
                  isOnline={isOnline}
                  onRequestMutation={(mut) => setPendingMutation(mut)}
                />
              </section>
            )}

            {/* ACTIVITY VIEW */}
            {currentTab === 'activity' && (
              <section className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                      Historial de acciones
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                      Registro de modos, rutinas, gestos, atajos personalizados y aplicaciones lanzadas.
                    </p>
                  </div>
                  {logs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setLogs([])}
                      className="px-4 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 glass-panel hover:bg-white/85 dark:hover:bg-white/10 rounded-xl whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      Limpiar historial
                    </button>
                  )}
                </div>

                {logs.length === 0 ? (
                  <div className="rounded-2xl glass-panel p-8 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      Aún no se ha ejecutado ninguna acción
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Activa un modo, ejecuta una rutina, haz un gesto o habla con {settings.wakeWord || 'Nexus'}.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl glass-panel divide-y divide-slate-200/70 dark:divide-white/10 overflow-hidden">
                    {logs.map((entry) => (
                      <div key={entry.id} className="p-4 sm:px-5 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 min-w-0">
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {entry.matchedName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{sourceLabel(entry.source)}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                entry.status === 'unmatched'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }
                            >
                              {entry.status === 'unmatched' ? 'Sin coincidencia' : 'Ejecutado'}
                            </span>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            {entry.timestamp}
                          </span>
                        </div>

                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          “{entry.commandText}”
                        </div>
                        <p className="text-sm text-slate-800 dark:text-slate-200">{entry.summary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right Console: Sticky on Desktop, Tab on Mobile */}
          <div
            className={`lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24 ${
              mobileView === 'voice' ? 'block' : 'hidden lg:block'
            }`}
          >
            <VoiceConsole
              settings={settings}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              deviceState={deviceState}
              onUpdateDeviceState={(patch) => setDeviceState((prev) => ({ ...prev, ...patch }))}
              activeMode={activeMode}
              onDeactivateMode={() => deactivateActiveMode('Desactivar modo', 'manual')}
              onExecuteCommand={handleVoiceOrTextCommand}
              onTriggerGesture={handleTriggerGesture}
              modes={modes}
              routines={routines}
              isProcessing={isProcessing}
              lastLog={logs[0] ?? null}
              pendingSuggestedRoutine={pendingSuggestedRoutine}
              onAcceptSuggestedRoutine={handleAcceptSuggestedRoutine}
              onDismissSuggestedRoutine={() => setPendingSuggestedRoutine(null)}
              timers={timers}
              onToggleTimer={(id) =>
                setTimers((prev) =>
                  prev.map((t) => (t.id === id ? { ...t, running: !t.running } : t))
                )
              }
              onRemoveTimer={(id) => setTimers((prev) => prev.filter((t) => t.id !== id))}
              quickSuggestions={quickSuggestions}
              isOnline={isOnline}
              onOpenScreenOff={() => setScreenOffOpen(true)}
              isInstallable={isInstallable}
              isInstalled={isInstalled}
              isIOS={isIOS}
              isMobile={isMobile}
              onInstallPWA={installPWA}
              onOpenInstallModal={() => setInstallModalOpen(true)}
              commandInputRef={commandInputRef}
            />
          </div>
        </div>
      </main>

      {/* Persistent Hidden Audio Engine for Offline Music across all tabs and Screen-Off mode */}
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setAudioCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) =>
          setAudioDuration(e.currentTarget.duration || currentOfflineTrack?.durationSec || 0)
        }
        onEnded={() => handleNextTrack()}
      />

      {/* Fixed Mobile Bottom Navigation Bar (< lg) */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] glass-panel border-x-0 border-b-0 grid grid-cols-6 items-center"
      >
        {(
          [
            { id: 'modes', label: 'Modos', icon: Layers },
            { id: 'routines', label: 'Rutinas', icon: Workflow },
            { id: 'voice', label: 'Voz', icon: Mic },
            { id: 'apps', label: 'Apps', icon: AppWindow },
            { id: 'workspace', label: 'Google', icon: Cloud },
            { id: 'activity', label: 'Hist.', icon: Activity },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const isSelected = mobileView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileView(item.id);
                if (item.id !== 'voice') {
                  setActiveTab(item.id);
                }
              }}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                isSelected
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[11px] font-medium tracking-tight truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Floating Glass Bubble Assistant + Avatar */}
      <FloatingBubble
        wakeWord={settings.wakeWord}
        avatarPhotoUrl={avatarPhotoUrl}
        onUpdateAvatarPhoto={handleUpdateAvatarPhoto}
        language={settings.language}
        isOnline={isOnline}
        isMobile={isMobile}
        supportsDisplayMedia={supportsDisplayMedia}
        onSendAssistantQuery={handleAssistantQuery}
      />

      {/* Screen-Off / Standby Voice Overlay */}
      <ScreenOffMode
        isOpen={screenOffOpen}
        onUnlock={() => setScreenOffOpen(false)}
        wakeWord={settings.wakeWord}
        language={settings.language}
        avatarPhotoUrl={avatarPhotoUrl}
        activeMode={activeMode}
        currentTrack={currentOfflineTrack}
        isMusicPlaying={isMusicPlaying}
        onToggleMusic={() => setIsMusicPlaying((p) => !p)}
        onNextTrack={handleNextTrack}
        onExecuteVoiceCommand={(text) => handleVoiceOrTextCommand(text, 'voice', false)}
        lastReply={logs[0]?.summary}
      />

      {/* Mandatory User Confirmation Modal for Workspace Writes */}
      {pendingMutation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar acción en Google Workspace"
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl glass-panel p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Confirmar acción en Google Workspace
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Nexus necesita tu confirmación antes de modificar o enviar información en tu cuenta.
              </p>
            </div>

            <div className="p-3.5 rounded-xl glass-surface-subtle text-xs space-y-1.5 text-slate-800 dark:text-slate-200">
              {pendingMutation.type === 'google_calendar_create' && (
                <>
                  <div>
                    <strong>Evento:</strong> {String(pendingMutation.args.summary || '')}
                  </div>
                  <div className="font-mono">
                    <strong>Inicio:</strong>{' '}
                    {new Date(String(pendingMutation.args.startIso || '')).toLocaleString('es-ES')}
                  </div>
                </>
              )}
              {pendingMutation.type === 'google_gmail_send' && (
                <>
                  <div>
                    <strong>Para:</strong> {String(pendingMutation.args.to || '')}
                  </div>
                  <div>
                    <strong>Asunto:</strong> {String(pendingMutation.args.subject || '')}
                  </div>
                  <div className="line-clamp-3 text-slate-600 dark:text-slate-300">
                    {String(pendingMutation.args.body || '')}
                  </div>
                </>
              )}
              {pendingMutation.type === 'google_tasks_create' && (
                <>
                  <div>
                    <strong>Nueva tarea:</strong> {String(pendingMutation.args.title || '')}
                  </div>
                  {pendingMutation.args.notes && (
                    <div>
                      <strong>Notas:</strong> {String(pendingMutation.args.notes)}
                    </div>
                  )}
                </>
              )}
            </div>

            {!accessToken ? (
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingMutation(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 glass-surface-subtle rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
                >
                  Conectar Google primero
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingMutation(null)}
                  disabled={mutationBusy}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 glass-surface-subtle rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmPendingMutation()}
                  disabled={mutationBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{mutationBusy ? 'Ejecutando...' : 'Confirmar y ejecutar'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <RoutineModal
        isOpen={modalOpen}
        kind={modalKind}
        wakeWord={settings.wakeWord}
        apps={apps}
        editingRoutine={editingRoutine}
        editingMode={editingMode}
        onClose={() => setModalOpen(false)}
        onSaveRoutine={handleSaveRoutine}
        onSaveMode={handleSaveMode}
      />

      <AddAppModal
        isOpen={addAppOpen}
        editingApp={editingApp}
        onClose={() => {
          setAddAppOpen(false);
          setEditingApp(null);
        }}
        onSave={handleSaveApp}
      />

      <InstallAppModal
        isOpen={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isMobile={isMobile}
        isIOS={isIOS}
        isAndroid={isAndroid}
        isMac={isMac}
        onInstallPWA={installPWA}
      />
    </div>
  );
}
