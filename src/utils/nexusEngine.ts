import { UI_STYLES, VOICE_PROFILES } from '../data/defaults';
import {
  ActionType,
  AppItem,
  DeviceState,
  InterpretResponse,
  ModeItem,
  NexusSettings,
  RoutineAction,
  RoutineItem,
  UIStyleId,
} from '../types/nexus';

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¡!¿?.,;:"'()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatAppVoiceCommand(app: AppItem, settings: NexusSettings): string {
  if (app.customVoicePhrase && app.customVoicePhrase.trim()) {
    return app.customVoicePhrase.trim();
  }
  const template = settings.appOpenTemplate || '{frase}, abre {app}';
  const wake = settings.wakeWord.trim() || 'Nexus';
  return template
    .replace(/\{frase\}/gi, wake)
    .replace(/\{app\}/gi, app.name)
    .replace(/^,\s*/, '')
    .trim();
}

export function stripWakeWord(normalized: string, wakeWord: string): {
  hadWakeWord: boolean;
  command: string;
} {
  const wake = normalizeText(wakeWord || '');
  if (!wake) {
    return { hadWakeWord: true, command: normalized };
  }

  const prefixes = [
    `oye ${wake}`,
    `hola ${wake}`,
    `ok ${wake}`,
    `hey ${wake}`,
    wake,
  ];

  for (const prefix of prefixes) {
    if (normalized === prefix) {
      return { hadWakeWord: true, command: '' };
    }
    if (normalized.startsWith(`${prefix} `)) {
      return { hadWakeWord: true, command: normalized.slice(prefix.length).trim() };
    }
  }

  const escaped = wake.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const containsWake = new RegExp(`\\b${escaped}\\b`).test(normalized);
  if (containsWake) {
    return {
      hadWakeWord: true,
      command: normalized.replace(new RegExp(`\\b${escaped}\\b`, 'g'), '').replace(/\s+/g, ' ').trim(),
    };
  }

  return { hadWakeWord: false, command: normalized };
}

function tokenSimilarity(a: string, b: string): number {
  const tokensA = new Set(a.split(' ').filter(Boolean));
  const tokensB = new Set(b.split(' ').filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap += 1;
  }
  return overlap / Math.max(tokensA.size, tokensB.size);
}

export interface LocalMatchResult {
  kind:
    | 'mode_activate'
    | 'mode_deactivate'
    | 'routine'
    | 'ad_hoc'
    | 'offline_music'
    | 'screen_off'
    | 'ui_style'
    | 'none';
  mode?: ModeItem;
  routine?: RoutineItem;
  actions?: RoutineAction[];
  musicCommand?: { action: 'play' | 'pause' | 'next' | 'prev'; query?: string };
  uiStyle?: UIStyleId;
  spokenReply?: string;
}

export function matchCommandLocally(
  rawTranscript: string,
  wakeWord: string,
  modes: ModeItem[],
  routines: RoutineItem[],
  apps: AppItem[],
  requireWakeWord: boolean
): LocalMatchResult {
  const normalized = normalizeText(rawTranscript);
  const { hadWakeWord, command } = stripWakeWord(normalized, wakeWord);

  if (requireWakeWord && !hadWakeWord) {
    return { kind: 'none' };
  }

  const target = command || normalized;
  if (!target) {
    return { kind: 'none' };
  }

  // 0. Screen-off mode command
  if (/(apaga|apagar|bloquear|pantalla apagada|modo bolsillo)/.test(target)) {
    return {
      kind: 'screen_off',
      spokenReply: 'Activando modo pantalla apagada. Sigo escuchando tus comandos.',
    };
  }

  // 0b. Offline downloaded music player commands (always available offline!)
  if (/(siguiente cancion|siguiente pista|cambia de cancion|proxima cancion)/.test(target)) {
    return {
      kind: 'offline_music',
      musicCommand: { action: 'next' },
      spokenReply: 'Pasando a la siguiente canción descargada.',
    };
  }
  if (/(cancion anterior|pista anterior|regresa la cancion)/.test(target)) {
    return {
      kind: 'offline_music',
      musicCommand: { action: 'prev' },
      spokenReply: 'Volviendo a la canción anterior.',
    };
  }
  if (/(pausa la musica|deten la musica|pausar musica|para la musica)/.test(target)) {
    return {
      kind: 'offline_music',
      musicCommand: { action: 'pause' },
      spokenReply: 'Música en pausa.',
    };
  }
  if (
    /(canciones descargadas|musica sin internet|musica sin conexion|musica offline|mis canciones|reproductor local|reproduce mi musica)/.test(
      target
    )
  ) {
    return {
      kind: 'offline_music',
      musicCommand: { action: 'play' },
      spokenReply: 'Reproduciendo tus canciones descargadas sin conexión.',
    };
  }

  // 0c. UI Style switching (8 styles available offline)
  const hasStyleIntent = /(estilo|diseno|interfaz|apariencia|cambia a|cambiar a|pon)/.test(target);
  for (const style of UI_STYLES) {
    const exactStyleMatch = style.keywords.some((kw) => {
      const nkw = normalizeText(kw);
      if (nkw === 'google') return hasStyleIntent && target.includes('material');
      return new RegExp(`\\b${nkw}\\b`).test(target) && (hasStyleIntent || nkw.length >= 6);
    });
    if (exactStyleMatch) {
      return {
        kind: 'ui_style',
        uiStyle: style.id,
        spokenReply: `Estilo de interfaz cambiado a ${style.name}.`,
      };
    }
  }

  // 1. Check deactivate mode intent
  if (
    /^(desactiva|apaga|salir|sal|deten|detener|quitar|quita)\s+(el\s+)?modo/.test(target) ||
    target === 'modo normal'
  ) {
    return {
      kind: 'mode_deactivate',
      spokenReply: 'Modo activo desactivado. Volviendo al estado normal.',
    };
  }

  // 2. Match Modes
  for (const mode of modes) {
    const methods = mode.executionMethods ?? ['manual', 'voice'];
    if (!methods.includes('voice')) continue;

    const rawCmd = normalizeText(mode.voiceCommand);
    const strippedCmd = stripWakeWord(rawCmd, wakeWord).command;
    const candidates = [
      rawCmd,
      strippedCmd,
      normalizeText(mode.name),
      ...mode.aliases.map((a) => normalizeText(a)),
    ].filter(Boolean);

    for (const cand of candidates) {
      if (
        normalized === cand ||
        target === cand ||
        target === `activa ${cand}` ||
        target === `activar ${cand}` ||
        target === `pon ${cand}` ||
        target === `inicia ${cand}` ||
        tokenSimilarity(target, cand) >= 0.85 ||
        tokenSimilarity(normalized, cand) >= 0.85
      ) {
        return {
          kind: 'mode_activate',
          mode,
          spokenReply: mode.spokenResponse,
        };
      }
    }
  }

  // 3. Match enabled Routines
  for (const routine of routines) {
    if (!routine.enabled) continue;
    const methods = routine.executionMethods ?? ['manual', 'voice'];
    if (!methods.includes('voice')) continue;

    const rawCmd = normalizeText(routine.voiceCommand);
    const strippedCmd = stripWakeWord(rawCmd, wakeWord).command;
    const candidates = [
      rawCmd,
      strippedCmd,
      normalizeText(routine.name),
      ...routine.aliases.map((a) => normalizeText(a)),
    ].filter(Boolean);

    for (const cand of candidates) {
      if (
        normalized === cand ||
        target === cand ||
        target === `ejecuta ${cand}` ||
        target === `activa ${cand}` ||
        tokenSimilarity(target, cand) >= 0.85 ||
        tokenSimilarity(normalized, cand) >= 0.85
      ) {
        return {
          kind: 'routine',
          routine,
          spokenReply: routine.spokenResponse,
        };
      }
    }
  }

  // 4. Match per-app custom voice phrase directly
  for (const app of apps) {
    if (!app.customVoicePhrase) continue;
    const customPhraseNorm = normalizeText(app.customVoicePhrase);
    const customStripped = stripWakeWord(customPhraseNorm, wakeWord).command;
    if (
      customPhraseNorm &&
      (normalized === customPhraseNorm ||
        target === customPhraseNorm ||
        target === customStripped ||
        tokenSimilarity(target, customStripped || customPhraseNorm) >= 0.85)
    ) {
      return {
        kind: 'ad_hoc',
        actions: [
          {
            id: `adhoc-custom-app-${app.id}-${Date.now()}`,
            type: 'open_app',
            label: `Abrir ${app.name}`,
            params: { appId: app.id, appName: app.name, url: app.url },
          },
        ],
        spokenReply: `Abriendo ${app.name}.`,
      };
    }
  }

  // 5. Direct simple commands (100% offline capable!)
  const adHoc: RoutineAction[] = [];
  const replies: string[] = [];

  if (/(abre|abrir|inicia|iniciar|lanza|lanzar|muestra|pon|ir a)\b/.test(target)) {
    for (const app of apps) {
      const appNameNorm = normalizeText(app.name);
      const matchesName = target.includes(appNameNorm);
      const matchesKeyword = app.keywords.some((kw) => {
        const kwNorm = normalizeText(kw);
        return kwNorm.length > 2 && new RegExp(`\\b${kwNorm}\\b`).test(target);
      });
      if (matchesName || matchesKeyword) {
        adHoc.push({
          id: `adhoc-app-${app.id}-${Date.now()}`,
          type: 'open_app',
          label: `Abrir ${app.name}`,
          params: { appId: app.id, appName: app.name, url: app.url },
        });
        replies.push(`Abriendo ${app.name}`);
      }
    }
  } else {
    for (const app of apps) {
      if (target === normalizeText(app.name)) {
        adHoc.push({
          id: `adhoc-app-direct-${app.id}-${Date.now()}`,
          type: 'open_app',
          label: `Abrir ${app.name}`,
          params: { appId: app.id, appName: app.name, url: app.url },
        });
        replies.push(`Abriendo ${app.name}`);
      }
    }
  }

  if (/\b(wifi|wi-fi)\b/.test(target)) {
    const enable = !/(apaga|desactiva|quita|desconecta)/.test(target);
    adHoc.push({
      id: `adhoc-wifi-${Date.now()}`,
      type: 'set_wifi',
      label: enable ? 'Activar Wi-Fi' : 'Desactivar Wi-Fi',
      params: { enabled: enable },
    });
    replies.push(enable ? 'Wi-Fi activado' : 'Wi-Fi desactivado');
  }

  if (/\bbluetooth\b/.test(target)) {
    const enable = !/(apaga|desactiva|quita|desconecta)/.test(target);
    adHoc.push({
      id: `adhoc-bt-${Date.now()}`,
      type: 'set_bluetooth',
      label: enable ? 'Activar Bluetooth' : 'Desactivar Bluetooth',
      params: { enabled: enable },
    });
    replies.push(enable ? 'Bluetooth activado' : 'Bluetooth desactivado');
  }

  if (/\b(no molestar|silencio|silenciar)\b/.test(target)) {
    const enable = !/(apaga|desactiva|quita)/.test(target);
    adHoc.push({
      id: `adhoc-dnd-${Date.now()}`,
      type: 'set_dnd',
      label: enable ? 'Activar No molestar' : 'Desactivar No molestar',
      params: { enabled: enable },
    });
    replies.push(enable ? 'No molestar activado' : 'No molestar desactivado');
  }

  if (/\b(modo oscuro|tema oscuro)\b/.test(target)) {
    adHoc.push({
      id: `adhoc-dark-${Date.now()}`,
      type: 'set_dark_mode',
      label: 'Activar tema oscuro',
      params: { enabled: true },
    });
    replies.push('Tema oscuro activado');
  } else if (/\b(modo claro|tema claro)\b/.test(target)) {
    adHoc.push({
      id: `adhoc-light-${Date.now()}`,
      type: 'set_dark_mode',
      label: 'Activar tema claro',
      params: { enabled: false },
    });
    replies.push('Tema claro activado');
  }

  if (/\b(ahorro de bateria|ahorrar bateria)\b/.test(target)) {
    const enable = !/(apaga|desactiva|quita)/.test(target);
    adHoc.push({
      id: `adhoc-bat-${Date.now()}`,
      type: 'set_battery_saver',
      label: enable ? 'Activar ahorro de batería' : 'Desactivar ahorro de batería',
      params: { enabled: enable },
    });
    replies.push(enable ? 'Ahorro de batería activado' : 'Ahorro de batería desactivado');
  }

  if (/\bbrillo\b/.test(target)) {
    const numMatch = target.match(/(\d{1,3})/);
    let level = 75;
    if (numMatch) {
      level = Math.min(100, Math.max(20, Number(numMatch[1])));
    } else if (/(baja|bajar|reduce|minim)/.test(target)) {
      level = 35;
    } else if (/(sube|subir|max|alto|aumenta)/.test(target)) {
      level = 95;
    }
    adHoc.push({
      id: `adhoc-bright-${Date.now()}`,
      type: 'set_brightness',
      label: `Brillo al ${level}%`,
      params: { level },
    });
    replies.push(`Brillo ajustado al ${level} por ciento`);
  }

  if (/\bvolumen\b/.test(target)) {
    const numMatch = target.match(/(\d{1,3})/);
    let level = 65;
    if (numMatch) {
      level = Math.min(100, Math.max(0, Number(numMatch[1])));
    } else if (/(baja|bajar|reduce)/.test(target)) {
      level = 25;
    } else if (/(sube|subir|max|alto|aumenta)/.test(target)) {
      level = 90;
    } else if (/(silencia|cero)/.test(target)) {
      level = 0;
    }
    adHoc.push({
      id: `adhoc-vol-${Date.now()}`,
      type: 'set_volume',
      label: `Volumen al ${level}%`,
      params: { level },
    });
    replies.push(`Volumen ajustado al ${level} por ciento`);
  }

  const timerMatch = target.match(
    /(?:temporizador|alarma|cronometro|aviso|cuenta)\s+(?:de|en)?\s*(\d{1,3})\s*(minuto|minutos|min)/
  );
  if (timerMatch) {
    const mins = Math.min(180, Math.max(1, Number(timerMatch[1])));
    adHoc.push({
      id: `adhoc-timer-${Date.now()}`,
      type: 'start_timer',
      label: `Temporizador de ${mins} min`,
      params: { minutes: mins, message: `Temporizador (${mins} min)` },
    });
    replies.push(`Temporizador de ${mins} minutos iniciado`);
  }

  if (adHoc.length > 0) {
    return {
      kind: 'ad_hoc',
      actions: adHoc,
      spokenReply: `${replies.join('. ')}.`,
    };
  }

  return { kind: 'none' };
}

export function applyActionsToDeviceState(
  prev: DeviceState,
  actions: RoutineAction[],
  apps: AppItem[]
): {
  nextState: DeviceState;
  openedApps: AppItem[];
  newTimers: Array<{ label: string; minutes: number }>;
  spokenMessages: string[];
} {
  const next: DeviceState = { ...prev };
  const openedApps: AppItem[] = [];
  const newTimers: Array<{ label: string; minutes: number }> = [];
  const spokenMessages: string[] = [];

  for (const action of actions) {
    switch (action.type) {
      case 'set_wifi':
        next.wifi = Boolean(action.params.enabled);
        break;
      case 'set_bluetooth':
        next.bluetooth = Boolean(action.params.enabled);
        break;
      case 'set_dnd':
        next.dnd = Boolean(action.params.enabled);
        break;
      case 'set_battery_saver':
        next.batterySaver = Boolean(action.params.enabled);
        break;
      case 'set_dark_mode':
        next.darkMode = Boolean(action.params.enabled);
        break;
      case 'set_brightness':
        next.brightness = Math.min(100, Math.max(20, Number(action.params.level ?? 80)));
        break;
      case 'set_volume':
        next.volume = Math.min(100, Math.max(0, Number(action.params.level ?? 65)));
        break;
      case 'open_app': {
        const found = apps.find((a) => a.id === action.params.appId);
        if (found) {
          openedApps.push(found);
          next.activeAppId = found.id;
          next.activeAppOpenedAt = new Date().toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
          });
        }
        break;
      }
      case 'open_url': {
        if (action.params.url) {
          const customApp: AppItem = {
            id: `url-${Date.now()}`,
            name: String(action.params.appName || action.label || 'Enlace web'),
            category: 'Utilidades',
            url: String(action.params.url),
            description: 'Enlace abierto por rutina',
            accentHex: '#2563EB',
            iconKey: 'globe',
            keywords: [],
          };
          openedApps.push(customApp);
        }
        break;
      }
      case 'start_timer': {
        const mins = Math.max(1, Number(action.params.minutes ?? 5));
        newTimers.push({
          label: String(action.params.message || action.label || 'Temporizador'),
          minutes: mins,
        });
        break;
      }
      case 'speak_text': {
        if (action.params.message) {
          spokenMessages.push(String(action.params.message));
        }
        break;
      }
    }
  }

  return { nextState: next, openedApps, newTimers, spokenMessages };
}

export function mapAiActionsToRoutineActions(
  aiActions: InterpretResponse['adHocActions'] = [],
  apps: AppItem[]
): RoutineAction[] {
  return aiActions.map((act, index) => {
    const matchedApp = act.appId ? apps.find((a) => a.id === act.appId) : undefined;
    return {
      id: `ai-act-${Date.now()}-${index}`,
      type: act.type as ActionType,
      label: act.label,
      params: {
        appId: matchedApp?.id ?? act.appId,
        appName: matchedApp?.name,
        url: matchedApp?.url ?? act.url,
        enabled: act.enabled,
        level: act.level,
        minutes: act.minutes,
        message: act.message,
      },
    };
  });
}

export interface SpeakOptions {
  lang?: string;
  enabled?: boolean;
  voiceProfileId?: string;
  pitch?: number;
  rate?: number;
}

export function speakNexusReply(text: string, options: SpeakOptions = {}): void {
  const {
    lang = 'es-ES',
    enabled = true,
    voiceProfileId = 'nexus-neutral',
    pitch,
    rate,
  } = options;

  if (!enabled || !text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();

    if (voiceProfileId.startsWith('system:')) {
      const targetUri = voiceProfileId.slice('system:'.length);
      const exactVoice = voices.find((v) => v.voiceURI === targetUri || v.name === targetUri);
      if (exactVoice) {
        utterance.voice = exactVoice;
        utterance.lang = exactVoice.lang || lang;
      } else {
        utterance.lang = lang;
      }
      utterance.pitch = pitch ?? 1.0;
      utterance.rate = rate ?? 1.0;
    } else {
      const profile =
        VOICE_PROFILES.find((p) => p.id === voiceProfileId) ?? VOICE_PROFILES[0];
      utterance.lang = profile.lang || lang;
      utterance.pitch = pitch ?? profile.pitch;
      utterance.rate = rate ?? profile.rate;

      const byKeyword = voices.find((v) =>
        profile.preferredKeywords.some((kw) => v.name.toLowerCase().includes(kw))
      );
      const byLang =
        voices.find((v) => v.lang.toLowerCase().startsWith(profile.lang.toLowerCase())) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('es'));

      if (byKeyword || byLang) {
        utterance.voice = byKeyword || byLang || null;
      }
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors on restricted environments
  }
}

export function playTimerChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.14);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.36);
    });
  } catch {
    // Ignore audio context errors
  }
}
