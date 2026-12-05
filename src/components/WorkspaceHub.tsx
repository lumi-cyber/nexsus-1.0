import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  ExternalLink,
  FolderOpen,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  createCalendarEvent,
  createGoogleTask,
  listGoogleTasks,
  listRecentEmails,
  listUpcomingEvents,
  searchDriveFiles,
  sendGmailMessage,
  WorkspaceDriveFile,
  WorkspaceEmail,
  WorkspaceEvent,
  WorkspaceTask,
} from '../services/workspaceApi';

export interface PendingWorkspaceMutation {
  id: string;
  type: 'google_calendar_create' | 'google_gmail_send' | 'google_tasks_create';
  args: Record<string, unknown>;
}

interface WorkspaceHubProps {
  googleUser: User | null;
  accessToken: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  isOnline: boolean;
  onRequestMutation: (mutation: PendingWorkspaceMutation) => void;
}

type WorkspaceSection = 'calendar' | 'gmail' | 'tasks' | 'drive';

export function WorkspaceHub({
  googleUser,
  accessToken,
  onSignIn,
  onSignOut,
  isOnline,
  onRequestMutation,
}: WorkspaceHubProps) {
  const [section, setSection] = useState<WorkspaceSection>('calendar');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [events, setEvents] = useState<WorkspaceEvent[]>([]);
  const [emails, setEmails] = useState<WorkspaceEmail[]>([]);
  const [tasks, setTasks] = useState<WorkspaceTask[]>([]);
  const [driveFiles, setDriveFiles] = useState<WorkspaceDriveFile[]>([]);
  const [driveQuery, setDriveQuery] = useState('');

  // Quick compose forms (always routed through confirmation modal)
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventTime, setNewEventTime] = useState('');
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [showEmailForm, setShowEmailForm] = useState(false);

  const loadSectionData = async (target: WorkspaceSection) => {
    if (!accessToken || !isOnline) return;
    setLoading(true);
    setError('');
    try {
      if (target === 'calendar') {
        setEvents(await listUpcomingEvents(accessToken));
      } else if (target === 'gmail') {
        setEmails(await listRecentEmails(accessToken));
      } else if (target === 'tasks') {
        setTasks(await listGoogleTasks(accessToken));
      } else if (target === 'drive') {
        setDriveFiles(await searchDriveFiles(accessToken, driveQuery));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al consultar Google Workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accessToken && isOnline) {
      void loadSectionData(section);
    }
  }, [accessToken, section, isOnline]);

  if (!accessToken) {
    return (
      <section className="rounded-2xl glass-panel p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Conectar Google Workspace
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-xl">
              Conecta tu cuenta de Google para que Nexus consulte y gestione tus eventos de Calendar, correos de Gmail, tareas y archivos de Drive con tu permiso.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={!isOnline}
            className="gsi-material-button shrink-0 disabled:opacity-50"
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span>Sign in with Google</span>
          </button>
        </div>

        {!isOnline && (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            Estás sin conexión a internet. Conéctate para sincronizar Google Workspace; tus comandos locales y canciones descargadas siguen funcionando.
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-2xl glass-panel p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white truncate">
            Google Workspace conectado
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
            {googleUser?.displayName || googleUser?.email || 'Cuenta de Google'} · Calendar, Gmail, Tasks y Drive
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadSectionData(section)}
            disabled={loading || !isOnline}
            aria-label="Actualizar"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl glass-surface-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200 glass-surface-subtle hover:bg-white/80 dark:hover:bg-white/10 rounded-xl"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Desconectar</span>
          </button>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'calendar', label: 'Calendar', icon: Calendar },
            { id: 'gmail', label: 'Gmail', icon: Mail },
            { id: 'tasks', label: 'Tasks', icon: CheckSquare },
            { id: 'drive', label: 'Drive', icon: FolderOpen },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'glass-surface-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400 bg-red-50/80 dark:bg-red-950/40 px-3 py-2 rounded-xl">
          {error}
        </p>
      )}

      {/* CALENDAR */}
      {section === 'calendar' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newEventTitle.trim()) return;
              const startDate = newEventTime
                ? new Date(newEventTime)
                : new Date(Date.now() + 3600 * 1000);
              const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
              onRequestMutation({
                id: `ev-${Date.now()}`,
                type: 'google_calendar_create',
                args: {
                  summary: newEventTitle.trim(),
                  startIso: startDate.toISOString(),
                  endIso: endDate.toISOString(),
                },
              });
              setNewEventTitle('');
              setNewEventTime('');
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={newEventTitle}
              onChange={(e) => setNewEventTitle(e.target.value)}
              placeholder="Nuevo evento en Calendar..."
              className="flex-1 min-w-0 px-3 py-2 min-h-[40px] text-xs rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white"
            />
            <input
              type="datetime-local"
              value={newEventTime}
              onChange={(e) => setNewEventTime(e.target.value)}
              className="w-full sm:w-auto min-w-0 px-3 py-2 min-h-[40px] text-xs rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agendar</span>
            </button>
          </form>

          {events.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              {loading ? 'Cargando eventos...' : 'No hay eventos próximos.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-xl overflow-hidden border border-slate-200/60 dark:border-white/10">
              {events.map((ev) => (
                <div key={ev.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white/40 dark:bg-slate-900/30">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {ev.summary}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {ev.start ? new Date(ev.start).toLocaleString('es-ES') : ''}
                    </div>
                  </div>
                  {ev.htmlLink && (
                    <a
                      href={ev.htmlLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-500 hover:text-blue-600 shrink-0"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* GMAIL */}
      {section === 'gmail' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowEmailForm((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showEmailForm ? 'Cerrar redacción' : 'Redactar correo'}</span>
            </button>
          </div>

          {showEmailForm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!emailTo.trim() || !emailSubject.trim()) return;
                onRequestMutation({
                  id: `mail-${Date.now()}`,
                  type: 'google_gmail_send',
                  args: {
                    to: emailTo.trim(),
                    subject: emailSubject.trim(),
                    body: emailBody.trim(),
                  },
                });
                setShowEmailForm(false);
                setEmailTo('');
                setEmailSubject('');
                setEmailBody('');
              }}
              className="p-3.5 rounded-xl glass-surface-subtle space-y-2.5"
            >
              <input
                type="email"
                value={emailTo}
                onChange={(e) => setEmailTo(e.target.value)}
                placeholder="Para (correo@ejemplo.com)"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/75"
              />
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Asunto"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/75"
              />
              <textarea
                rows={2}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                placeholder="Mensaje..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/75"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                Preparar envío
              </button>
            </form>
          )}

          {emails.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              {loading ? 'Cargando mensajes...' : 'No se encontraron correos recientes.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-xl overflow-hidden border border-slate-200/60 dark:border-white/10">
              {emails.map((mail) => (
                <div key={mail.id} className="px-3.5 py-2.5 space-y-0.5 bg-white/40 dark:bg-slate-900/30">
                  <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {mail.subject}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {mail.from}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                    {mail.snippet}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TASKS */}
      {section === 'tasks' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTaskTitle.trim()) return;
              onRequestMutation({
                id: `task-${Date.now()}`,
                type: 'google_tasks_create',
                args: { title: newTaskTitle.trim() },
              });
              setNewTaskTitle('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Nueva tarea en Google Tasks..."
              className="flex-1 min-w-0 px-3 py-2 min-h-[40px] text-xs rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Añadir</span>
            </button>
          </form>

          {tasks.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              {loading ? 'Cargando tareas...' : 'No tienes tareas pendientes.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-xl overflow-hidden border border-slate-200/60 dark:border-white/10">
              {tasks.map((t) => (
                <div key={t.id} className="px-3.5 py-2.5 bg-white/40 dark:bg-slate-900/30">
                  <div className="text-sm font-medium text-slate-900 dark:text-white">{t.title}</div>
                  {t.notes && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t.notes}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DRIVE */}
      {section === 'drive' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadSectionData('drive');
            }}
            className="flex gap-2"
          >
            <input
              type="search"
              value={driveQuery}
              onChange={(e) => setDriveQuery(e.target.value)}
              placeholder="Buscar archivo en Google Drive..."
              className="flex-1 min-w-0 px-3 py-2 min-h-[40px] text-xs rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/75 dark:bg-slate-900/70 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              Buscar
            </button>
          </form>

          {driveFiles.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              {loading ? 'Buscando en Drive...' : 'No se encontraron archivos.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-xl overflow-hidden border border-slate-200/60 dark:border-white/10">
              {driveFiles.map((file) => (
                <div key={file.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white/40 dark:bg-slate-900/30">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {file.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {file.mimeType}
                    </div>
                  </div>
                  {file.webViewLink && (
                    <a
                      href={file.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-500 hover:text-blue-600 shrink-0"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export async function executeConfirmedMutation(
  token: string,
  mutation: PendingWorkspaceMutation
): Promise<string> {
  if (mutation.type === 'google_calendar_create') {
    await createCalendarEvent(token, {
      summary: String(mutation.args.summary || 'Evento Nexus'),
      startIso: String(mutation.args.startIso || new Date().toISOString()),
      endIso: String(mutation.args.endIso || new Date(Date.now() + 3600000).toISOString()),
      description: mutation.args.description ? String(mutation.args.description) : undefined,
    });
    return `Evento "${mutation.args.summary}" creado en Google Calendar.`;
  }
  if (mutation.type === 'google_gmail_send') {
    await sendGmailMessage(token, {
      to: String(mutation.args.to || ''),
      subject: String(mutation.args.subject || ''),
      body: String(mutation.args.body || ''),
    });
    return `Correo enviado a ${mutation.args.to}.`;
  }
  await createGoogleTask(token, {
    title: String(mutation.args.title || 'Nueva tarea'),
    notes: mutation.args.notes ? String(mutation.args.notes) : undefined,
  });
  return `Tarea "${mutation.args.title}" añadida a Google Tasks.`;
}
