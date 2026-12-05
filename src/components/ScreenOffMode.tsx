import { useEffect, useRef, useState } from 'react';
import { LockOpen, Mic, MicOff, Pause, Play, SkipForward } from 'lucide-react';
import { OfflineTrack } from '../services/offlineMusicDb';
import { ModeItem } from '../types/nexus';
import { NexusAvatar } from './NexusAvatar';

interface ScreenOffModeProps {
  isOpen: boolean;
  onUnlock: () => void;
  wakeWord: string;
  language: string;
  avatarPhotoUrl: string | null;
  activeMode?: ModeItem;
  currentTrack: OfflineTrack | null;
  isMusicPlaying: boolean;
  onToggleMusic: () => void;
  onNextTrack: () => void;
  onExecuteVoiceCommand: (text: string) => Promise<void>;
  lastReply?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: { length: number; [k: number]: { isFinal: boolean; [j: number]: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function ScreenOffMode({
  isOpen,
  onUnlock,
  wakeWord,
  language,
  avatarPhotoUrl,
  activeMode,
  currentTrack,
  isMusicPlaying,
  onToggleMusic,
  onNextTrack,
  onExecuteVoiceCommand,
  lastReply,
}: ScreenOffModeProps) {
  const [clock, setClock] = useState('');
  const [listening, setListening] = useState(false);
  const [heardText, setHeardText] = useState('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wakeLockRef = useRef<{ release?: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const updateClock = () => {
      setClock(
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    };
    updateClock();
    const timer = window.setInterval(updateClock, 10000);

    const requestWakeLock = () => {
      const navWithWakeLock = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (navWithWakeLock.wakeLock?.request && document.visibilityState === 'visible') {
        void navWithWakeLock.wakeLock
          .request('screen')
          .then((sentinel) => {
            wakeLockRef.current = sentinel;
          })
          .catch(() => {});
      }
    };

    requestWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onUnlock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('keydown', handleKeyDown);
      void wakeLockRef.current?.release?.().catch(() => {});
      wakeLockRef.current = null;
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
    };
  }, [isOpen, onUnlock]);

  if (!isOpen) return null;

  const toggleStandbyMic = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = language;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let interim = '';
      let finalTxt = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const t = res[0]?.transcript || '';
        if (res.isFinal) finalTxt += `${t} `;
        else interim += t;
      }
      setHeardText(interim.trim());
      if (finalTxt.trim()) {
        setHeardText(finalTxt.trim());
        void onExecuteVoiceCommand(finalTxt.trim());
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <div
      className="fixed inset-0 min-h-dvh z-50 bg-black text-slate-200 flex flex-col items-center justify-between px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] overscroll-none select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Modo pantalla apagada"
    >
      <div className="text-center space-y-2 pt-4">
        <div className="text-5xl sm:text-6xl font-display font-semibold tracking-tight tabular-nums text-slate-100">
          {clock}
        </div>
        <div className="text-xs text-slate-400">
          {activeMode ? `${activeMode.name} activo` : `${wakeWord || 'Nexus'} en espera`} · Funciona con pantalla apagada / segundo plano
        </div>
      </div>

      {/* Center Blind-Touch Voice Orb + Avatar */}
      <div className="flex flex-col items-center gap-6 max-w-sm w-full text-center">
        <button
          type="button"
          onClick={toggleStandbyMic}
          className={`w-36 h-36 rounded-full flex flex-col items-center justify-center gap-2 border transition-all active:scale-95 ${
            listening
              ? 'border-blue-400 bg-blue-950/50 text-blue-200 shadow-[0_0_50px_rgba(37,99,235,0.35)]'
              : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
          }`}
        >
          <NexusAvatar customPhotoUrl={avatarPhotoUrl} size="md" isActive={listening} />
          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{listening ? 'Escuchando...' : 'Activar voz'}</span>
          </span>
        </button>

        {(heardText || lastReply) && (
          <div className="space-y-1 text-xs">
            {heardText && <div className="font-mono text-blue-300">“{heardText}”</div>}
            {lastReply && <div className="text-slate-400 line-clamp-2">{lastReply}</div>}
          </div>
        )}

        {/* Lock-screen Offline Music Controls */}
        {currentTrack && (
          <div className="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 text-left">
              <div className="text-xs font-medium text-slate-100 truncate">{currentTrack.title}</div>
              <div className="text-[11px] text-slate-400 truncate">{currentTrack.artist}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleMusic}
                aria-label={isMusicPlaying ? 'Pausar música' : 'Reproducir música'}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white"
              >
                {isMusicPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onNextTrack}
                aria-label="Siguiente canción"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onUnlock}
        className="inline-flex items-center gap-2 px-5 py-3 min-h-[48px] rounded-2xl border border-white/15 bg-white/5 hover:bg-white/15 text-sm font-medium text-slate-200 transition-colors"
      >
        <LockOpen className="w-4 h-4" />
        <span>Desbloquear pantalla</span>
      </button>
    </div>
  );
}
