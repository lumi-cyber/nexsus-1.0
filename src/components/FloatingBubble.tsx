import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  RotateCcw,
  Send,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { NexusAvatar, resizeAvatarImage } from './NexusAvatar';

export interface BubbleMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  links?: Array<{ title: string; uri: string }>;
  screenUsed?: boolean;
}

interface FloatingBubbleProps {
  wakeWord: string;
  avatarPhotoUrl: string | null;
  onUpdateAvatarPhoto: (dataUrl: string | null) => void;
  language: string;
  isOnline: boolean;
  isMobile: boolean;
  supportsDisplayMedia: boolean;
  onSendAssistantQuery: (params: {
    message: string;
    history: Array<{ role: 'user' | 'model'; text: string }>;
    screenImageBase64?: string;
  }) => Promise<{
    reply: string;
    groundingLinks?: Array<{ title: string; uri: string }>;
  }>;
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

function resizeScreenImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No canvas context'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Read error'));
    reader.readAsDataURL(file);
  });
}

export function FloatingBubble({
  wakeWord,
  avatarPhotoUrl,
  onUpdateAvatarPhoto,
  language,
  isOnline,
  isMobile,
  supportsDisplayMedia,
  onSendAssistantQuery,
}: FloatingBubbleProps) {
  const [open, setOpen] = useState(false);
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<BubbleMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: `Hola, soy ${wakeWord || 'Nexus'}. Pídeme lo que necesites: abrir apps, buscar con Google, consultar tus archivos o analizar lo que tienes en pantalla.`,
    },
  ]);

  // Screen capture / mobile screenshot attachment state
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [attachedScreenshot, setAttachedScreenshot] = useState<string | null>(null);
  const [screenError, setScreenError] = useState('');
  const [attachScreenNext, setAttachScreenNext] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const screenUploadRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  useEffect(() => {
    if (videoRef.current && screenStream) {
      videoRef.current.srcObject = screenStream;
      void videoRef.current.play().catch(() => {});
    }
    return () => {
      // Keep stream alive while user wants permission active
    };
  }, [screenStream]);

  useEffect(() => {
    return () => {
      screenStream?.getTracks().forEach((t) => t.stop());
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const requestScreenPermission = async () => {
    setScreenError('');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setScreenError('Tu navegador no admite captura de pantalla externa; usaré el contexto interno de Nexus.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setScreenStream(null);
        setAttachScreenNext(false);
      });
      setScreenStream(stream);
      setAttachScreenNext(true);
    } catch {
      setScreenError('Permiso de pantalla cancelado o no disponible.');
    }
  };

  const stopScreenPermission = () => {
    screenStream?.getTracks().forEach((t) => t.stop());
    setScreenStream(null);
    setAttachScreenNext(false);
  };

  const captureCurrentScreenFrame = (): string | undefined => {
    if (!screenStream || !videoRef.current) return undefined;
    const video = videoRef.current;
    if (video.videoWidth === 0 || video.videoHeight === 0) return undefined;
    const canvas = document.createElement('canvas');
    const targetW = Math.min(1024, video.videoWidth);
    const scale = targetW / video.videoWidth;
    canvas.width = targetW;
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScreenError('');
    try {
      const jpegDataUrl = await resizeScreenImage(file);
      setAttachedScreenshot(jpegDataUrl);
    } catch {
      setScreenError('No se pudo leer la captura o fotografía seleccionada.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmitText = async (textToSend: string, forceScreen = false) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const useLiveScreen = Boolean(screenStream && (attachScreenNext || forceScreen));
    const frameBase64 = attachedScreenshot || (useLiveScreen ? captureCurrentScreenFrame() : undefined);

    const userMsg: BubbleMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      screenUsed: Boolean(frameBase64),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setAttachedScreenshot(null);
    setLoading(true);

    try {
      const historyPayload = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));

      const result = await onSendAssistantQuery({
        message: trimmed,
        history: historyPayload,
        screenImageBase64: frameBase64,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: result.reply,
          links: result.groundingLinks,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text:
            err instanceof Error
              ? err.message
              : 'No pude completar la consulta en este momento.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeAvatarImage(file);
      onUpdateAvatarPhoto(dataUrl);
      setShowAvatarMenu(false);
    } catch {
      // Ignore invalid image
    } finally {
      e.target.value = '';
    }
  };

  const toggleVoiceInput = () => {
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
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (event) => {
      let text = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          text += `${event.results[i][0]?.transcript || ''} `;
        }
      }
      if (text.trim()) {
        void handleSubmitText(text.trim());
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
    <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-3 sm:right-4 lg:bottom-6 lg:right-6 z-40 flex flex-col items-end gap-3">
      {/* Hidden video element to grab display frames */}
      <video ref={videoRef} muted playsInline className="hidden" />
      <input
        ref={screenUploadRef}
        type="file"
        accept="image/*"
        onChange={handleScreenshotUpload}
        className="hidden"
      />

      {open && (
        <section
          aria-label="Burbuja asistente Nexus"
          className="w-[calc(100vw-1.5rem)] sm:w-[390px] max-h-[min(74dvh,560px)] flex flex-col rounded-3xl glass-panel overflow-hidden shadow-2xl"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setShowAvatarMenu((s) => !s)}
                title="Cambiar foto del avatar"
                className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <NexusAvatar customPhotoUrl={avatarPhotoUrl} size="sm" isActive={loading || listening} />
              </button>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {wakeWord || 'Nexus'} · Gemini
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isOnline ? 'Búsqueda, Workspace y pantalla' : 'Modo sin conexión'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowAvatarMenu((s) => !s)}
                aria-label="Personalizar avatar"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Minimizar burbuja"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Avatar Customization Sub-panel */}
          {showAvatarMenu && (
            <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/10 glass-surface-subtle flex items-center justify-between gap-2 text-xs">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Elegir foto de avatar</span>
              </button>
              {avatarPhotoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateAvatarPhoto(null);
                    setShowAvatarMenu(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-200"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Usar personaje</span>
                </button>
              )}
            </div>
          )}

          {/* Screen Permission & Mobile Screenshot Fallback Strip */}
          <div className="px-4 py-2.5 border-b border-slate-200/70 dark:border-white/10 glass-surface-subtle flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {screenStream || attachedScreenshot ? (
                <Monitor className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              ) : (
                <MonitorOff className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <span className="truncate text-slate-700 dark:text-slate-200">
                {attachedScreenshot
                  ? 'Captura adjunta lista'
                  : screenStream
                  ? 'Permiso de pantalla activo'
                  : isMobile && !supportsDisplayMedia
                  ? 'Captura o foto de pantalla'
                  : 'Lectura de pantalla'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {attachedScreenshot ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSubmitText(
                        'Analiza esta imagen o captura de pantalla y dime en qué me puedes ayudar.'
                      )
                    }
                    disabled={loading}
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
                  >
                    Analizar
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttachedScreenshot(null)}
                    className="px-2 py-1 rounded-lg border border-slate-300/80 dark:border-white/15 text-slate-600 dark:text-slate-300"
                  >
                    Quitar
                  </button>
                </>
              ) : screenStream ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSubmitText(
                        'Analiza qué hay en mi pantalla y dime en qué me puedes ayudar.',
                        true
                      )
                    }
                    disabled={loading}
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
                  >
                    Leer pantalla
                  </button>
                  <button
                    type="button"
                    onClick={stopScreenPermission}
                    className="px-2 py-1 rounded-lg border border-slate-300/80 dark:border-white/15 text-slate-600 dark:text-slate-300"
                  >
                    Revocar
                  </button>
                </>
              ) : supportsDisplayMedia ? (
                <>
                  <button
                    type="button"
                    onClick={() => screenUploadRef.current?.click()}
                    title="Adjuntar captura o foto"
                    aria-label="Adjuntar captura o foto"
                    className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg border border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/10"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void requestScreenPermission()}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium"
                  >
                    Permitir pantalla
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => screenUploadRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Subir captura</span>
                </button>
              )}
            </div>
          </div>

          {screenError && (
            <div className="px-4 py-1.5 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40">
              {screenError}
            </div>
          )}

          {/* Chat Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[220px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'glass-surface-subtle text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {msg.screenUsed && (
                    <div className="text-[10px] opacity-80 mb-1 flex items-center gap-1">
                      <Monitor className="w-3 h-3" />
                      <span>Incluye captura de pantalla</span>
                    </div>
                  )}
                  {msg.text}

                  {msg.links && msg.links.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-white/10 space-y-1">
                      {msg.links.slice(0, 3).map((link) => (
                        <a
                          key={link.uri}
                          href={link.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{link.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Consultando herramientas...</span>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitText(input);
            }}
            className="p-3 border-t border-slate-200/70 dark:border-white/10 flex items-center gap-2 shrink-0"
          >
            {!isOnline && <WifiOff className="w-4 h-4 text-amber-500 shrink-0" />}
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={listening ? 'Detener micrófono' : 'Hablar con burbuja'}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors shrink-0 ${
                listening
                  ? 'bg-red-600 text-white'
                  : 'glass-surface-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pide cualquier cosa o pregunta..."
              className="flex-1 min-w-0 px-3 py-2 min-h-[40px] text-sm rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/75 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />

            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Enviar"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      )}

      {/* Floating Glass Bubble Trigger with Character Avatar */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Cerrar burbuja Nexus' : 'Abrir burbuja Nexus'}
        className="group relative flex items-center gap-2.5 p-1.5 pr-3.5 rounded-full glass-panel hover:scale-[1.03] active:scale-[0.98] transition-all shadow-xl focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <NexusAvatar customPhotoUrl={avatarPhotoUrl} size="md" isActive={open || loading || listening} />
        <div className="text-left hidden sm:block">
          <div className="text-xs font-semibold text-slate-900 dark:text-white leading-tight flex items-center gap-1">
            <span>{wakeWord || 'Nexus'}</span>
            <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight">
            {open ? 'Ocultar' : 'Preguntar'}
          </div>
        </div>
      </button>
    </div>
  );
}
