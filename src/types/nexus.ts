export type AppCategory =
  | 'Música'
  | 'Productividad'
  | 'Navegación'
  | 'Comunicación'
  | 'Entretenimiento'
  | 'Utilidades';

export type ExecutionMethod = 'manual' | 'voice' | 'automatic' | 'gesture' | 'custom';

export type GestureType = 'double_tap' | 'long_press' | 'swipe_up' | 'swipe_left';

export interface VoiceProfile {
  id: string;
  label: string;
  description: string;
  lang: string;
  pitch: number;
  rate: number;
  preferredKeywords: string[];
  systemVoiceURI?: string;
}

export interface AppItem {
  id: string;
  name: string;
  category: AppCategory;
  url: string;
  description: string;
  accentHex: string;
  iconKey: string;
  keywords: string[];
  customVoicePhrase?: string;
  custom?: boolean;
}

export type ActionType =
  | 'open_app'
  | 'open_url'
  | 'set_wifi'
  | 'set_bluetooth'
  | 'set_dnd'
  | 'set_battery_saver'
  | 'set_dark_mode'
  | 'set_brightness'
  | 'set_volume'
  | 'start_timer'
  | 'speak_text';

export interface RoutineAction {
  id: string;
  type: ActionType;
  label: string;
  params: {
    appId?: string;
    appName?: string;
    url?: string;
    enabled?: boolean;
    level?: number;
    minutes?: number;
    message?: string;
  };
}

export interface ModeItem {
  id: string;
  name: string;
  description: string;
  iconKey: string;
  accentColor: string;
  voiceCommand: string;
  aliases: string[];
  active: boolean;
  scheduleText: string;
  spokenResponse: string;
  executionMethods: ExecutionMethod[];
  gestureType?: GestureType;
  automaticRule?: string;
  customRule?: string;
  shortcutKey?: string;
  actions: RoutineAction[];
}

export type TriggerType = 'voice' | 'time' | 'battery' | 'connection';

export interface RoutineItem {
  id: string;
  name: string;
  enabled: boolean;
  triggerType: TriggerType;
  voiceCommand: string;
  aliases: string[];
  secondaryCondition?: string;
  spokenResponse: string;
  executionMethods: ExecutionMethod[];
  gestureType?: GestureType;
  automaticRule?: string;
  customRule?: string;
  shortcutKey?: string;
  actions: RoutineAction[];
  runCount: number;
  lastRunAt?: string;
}

export interface DeviceState {
  wifi: boolean;
  bluetooth: boolean;
  dnd: boolean;
  batterySaver: boolean;
  darkMode: boolean;
  brightness: number;
  volume: number;
  activeAppId: string | null;
  activeAppOpenedAt: string | null;
}

export interface ActiveTimer {
  id: string;
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
}

export interface ExecutionLog {
  id: string;
  timestamp: string;
  source: 'voice' | 'manual' | 'ai' | 'gesture' | 'automatic' | 'custom';
  commandText: string;
  matchedName: string;
  summary: string;
  openedApps: AppItem[];
  status: 'success' | 'partial' | 'unmatched';
}

export type UIStyleId =
  | 'glass'
  | 'neumorphism'
  | 'minimalism'
  | 'claymorphism'
  | 'flat'
  | 'material'
  | 'bento'
  | 'y2k';

export interface NexusSettings {
  wakeWord: string;
  requireWakeWordPrefix: boolean;
  appOpenTemplate: string;
  voiceFeedbackEnabled: boolean;
  continuousListening: boolean;
  language: 'es-ES' | 'es-MX' | 'es-419' | 'en-US';
  voiceProfileId: string;
  voicePitch: number;
  voiceRate: number;
  uiStyle: UIStyleId;
}

export interface InterpretResponse {
  intent:
    | 'activate_mode'
    | 'deactivate_mode'
    | 'run_routine'
    | 'ad_hoc_actions'
    | 'create_routine'
    | 'unknown';
  targetId?: string;
  spokenReply: string;
  adHocActions?: Array<{
    type: ActionType;
    label: string;
    appId?: string;
    url?: string;
    enabled?: boolean;
    level?: number;
    minutes?: number;
    message?: string;
  }>;
  suggestedRoutine?: {
    name: string;
    voiceCommand: string;
    spokenResponse: string;
    actions: Array<{
      type: ActionType;
      label: string;
      appId?: string;
      url?: string;
      enabled?: boolean;
      level?: number;
      minutes?: number;
      message?: string;
    }>;
  };
}
