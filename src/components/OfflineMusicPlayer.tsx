import React, { useRef, useState } from 'react';
import {
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import { OfflineTrack } from '../services/offlineMusicDb';

interface OfflineMusicPlayerProps {
  tracks: OfflineTrack[];
  currentTrackIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isOnline: boolean;
  onSelectTrack: (index: number, autoPlay?: boolean) => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
  onImportFiles: (files: FileList) => Promise<void>;
  onDeleteTrack: (id: string) => Promise<void>;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function OfflineMusicPlayer({
  tracks,
  currentTrackIndex,
  isPlaying,
  currentTime,
  duration,
  isOnline,
  onSelectTrack,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onImportFiles,
  onDeleteTrack,
}: OfflineMusicPlayerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const currentTrack = tracks[currentTrackIndex] ?? null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setUploading(true);
    try {
      await onImportFiles(e.target.files);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <section className="rounded-2xl glass-panel p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Música descargada (Sin internet)
            </h2>
            {!isOnline && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                <WifiOff className="w-3.5 h-3.5" />
                Modo sin conexión
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Guarda tus canciones MP3, WAV o M4A localmente y reprodúcelas por voz sin datos ni Wi-Fi.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          multiple
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Guardando...' : 'Importar canciones'}</span>
        </button>
      </div>

      {/* Active Track Player */}
      {currentTrack && (
        <div className="p-4 rounded-xl glass-surface-subtle space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Music2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {currentTrack.title}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  {currentTrack.artist}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onPrev}
                aria-label="Canción anterior"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/10"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Siguiente canción"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/10"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 w-10">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.5}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Progreso de canción"
              className="flex-1 accent-blue-600"
            />
            <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 w-10 text-right">
              {formatDuration(duration)}
            </span>
          </div>
        </div>
      )}

      {/* Downloaded Track List */}
      <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-xl overflow-hidden border border-slate-200/60 dark:border-white/10">
        {tracks.map((track, idx) => {
          const selected = idx === currentTrackIndex;
          return (
            <div
              key={track.id}
              className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                selected
                  ? 'bg-blue-500/12 dark:bg-blue-500/15'
                  : 'bg-white/40 dark:bg-slate-900/30 hover:bg-white/65 dark:hover:bg-white/10'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectTrack(idx, true)}
                className="flex-1 min-w-0 text-left flex items-center gap-3 py-1"
              >
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 w-5">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {track.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {track.artist} {selected && isPlaying ? '· Reproduciendo' : ''}
                  </div>
                </div>
              </button>

              {!track.builtIn && (
                <button
                  type="button"
                  onClick={() => void onDeleteTrack(track.id)}
                  aria-label={`Eliminar ${track.title}`}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50/70 dark:hover:bg-red-950/40 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
