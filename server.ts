import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Content, FunctionDeclaration, Part } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const actionSchema = {
  type: Type.OBJECT,
  properties: {
    type: {
      type: Type.STRING,
      description:
        'Must be one of: open_app, open_url, set_wifi, set_bluetooth, set_dnd, set_battery_saver, set_dark_mode, set_brightness, set_volume, start_timer, speak_text',
    },
    label: {
      type: Type.STRING,
      description: 'Short Spanish action label, e.g. "Abrir Spotify", "Activar No molestar"',
    },
    appId: {
      type: Type.STRING,
      description: 'Matching app id from the provided apps catalog if type is open_app',
    },
    url: {
      type: Type.STRING,
      description: 'URL if type is open_url',
    },
    enabled: {
      type: Type.BOOLEAN,
      description: 'Boolean toggle value for wifi, bluetooth, dnd, battery_saver, dark_mode',
    },
    level: {
      type: Type.NUMBER,
      description: 'Percentage 0-100 for brightness or volume',
    },
    minutes: {
      type: Type.NUMBER,
      description: 'Timer duration in minutes for start_timer',
    },
    message: {
      type: Type.STRING,
      description: 'Text message for speak_text or timer label',
    },
  },
  required: ['type', 'label'],
};

const assistantFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'nexus_control_device',
    description:
      'Control device state, open an application from the catalog, open a URL, start a timer, or play downloaded offline music.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actionType: {
          type: Type.STRING,
          description:
            'One of: open_app, open_url, set_wifi, set_bluetooth, set_dnd, set_battery_saver, set_dark_mode, set_brightness, set_volume, start_timer, play_offline_music, pause_offline_music, next_offline_track',
        },
        appId: { type: Type.STRING, description: 'App ID from Nexus catalog when actionType is open_app' },
        url: { type: Type.STRING, description: 'URL when actionType is open_url' },
        enabled: { type: Type.BOOLEAN, description: 'Toggle boolean for wifi/bluetooth/dnd/darkMode/batterySaver' },
        level: { type: Type.NUMBER, description: 'Level 0-100 for brightness or volume' },
        minutes: { type: Type.NUMBER, description: 'Minutes for start_timer' },
        label: { type: Type.STRING, description: 'Short Spanish label or track query' },
      },
      required: ['actionType', 'label'],
    },
  },
  {
    name: 'nexus_run_mode_or_routine',
    description: 'Activate/deactivate a Nexus Mode or execute a saved Routine.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: { type: Type.STRING, description: 'mode, deactivate_mode, or routine' },
        targetId: { type: Type.STRING, description: 'ID of the mode or routine to execute' },
      },
      required: ['kind'],
    },
  },
  {
    name: 'google_calendar_list',
    description: 'Read the user upcoming events from Google Calendar.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxResults: { type: Type.NUMBER, description: 'Max events to return (default 6)' },
      },
    },
  },
  {
    name: 'google_calendar_create',
    description:
      'Propose creating a new event on Google Calendar. Requires user confirmation before saving.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING, description: 'Event title' },
        startIso: { type: Type.STRING, description: 'ISO 8601 start datetime, e.g. 2026-12-05T10:00:00-08:00' },
        endIso: { type: Type.STRING, description: 'ISO 8601 end datetime' },
        description: { type: Type.STRING, description: 'Optional event notes' },
      },
      required: ['summary', 'startIso', 'endIso'],
    },
  },
  {
    name: 'google_gmail_list',
    description: 'Read recent emails from the user Gmail inbox.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Optional Gmail search query' },
      },
    },
  },
  {
    name: 'google_gmail_send',
    description: 'Propose sending an email via Gmail. Requires explicit user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        to: { type: Type.STRING, description: 'Recipient email address' },
        subject: { type: Type.STRING, description: 'Email subject' },
        body: { type: Type.STRING, description: 'Plain text email body' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'google_tasks_list',
    description: 'Read pending tasks from Google Tasks.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxResults: { type: Type.NUMBER, description: 'Max tasks to fetch' },
      },
    },
  },
  {
    name: 'google_tasks_create',
    description: 'Propose adding a new task to Google Tasks. Requires user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Task title' },
        notes: { type: Type.STRING, description: 'Optional task notes' },
      },
      required: ['title'],
    },
  },
  {
    name: 'google_drive_search',
    description: 'Search files in the user Google Drive.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Optional filename search text' },
      },
    },
  },
];

async function executeReadWorkspaceTool(
  name: string,
  args: Record<string, unknown>,
  bearerToken: string | null
): Promise<Record<string, unknown>> {
  if (!bearerToken) {
    return {
      error: 'USER_NOT_CONNECTED',
      message: 'El usuario aún no ha iniciado sesión con Google Workspace en Nexus.',
    };
  }

  try {
    if (name === 'google_calendar_list') {
      const maxResults = Math.min(10, Math.max(1, Number(args.maxResults || 6)));
      const timeMin = new Date().toISOString();
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
          timeMin
        )}&singleEvents=true&orderBy=startTime&maxResults=${maxResults}`,
        { headers: { Authorization: bearerToken } }
      );
      if (!res.ok) {
        return { error: `Calendar HTTP ${res.status}` };
      }
      const data = await res.json();
      const events = (data.items || []).map((it: Record<string, unknown>) => ({
        summary: it.summary,
        start: (it.start as Record<string, unknown>)?.dateTime || (it.start as Record<string, unknown>)?.date,
        location: it.location,
      }));
      return { events };
    }

    if (name === 'google_gmail_list') {
      const q = args.query ? `&q=${encodeURIComponent(String(args.query))}` : '';
      const listRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5${q}`,
        { headers: { Authorization: bearerToken } }
      );
      if (!listRes.ok) {
        return { error: `Gmail HTTP ${listRes.status}` };
      }
      const listData = await listRes.json();
      const ids: Array<{ id: string }> = listData.messages || [];
      const emails = await Promise.all(
        ids.slice(0, 5).map(async (m) => {
          const r = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            { headers: { Authorization: bearerToken } }
          );
          if (!r.ok) return null;
          const d = await r.json();
          const hdrs: Array<{ name: string; value: string }> = d.payload?.headers || [];
          const pick = (k: string) => hdrs.find((h) => h.name.toLowerCase() === k.toLowerCase())?.value || '';
          return {
            subject: pick('Subject'),
            from: pick('From'),
            date: pick('Date'),
            snippet: d.snippet,
          };
        })
      );
      return { emails: emails.filter(Boolean) };
    }

    if (name === 'google_tasks_list') {
      const maxResults = Math.min(15, Math.max(1, Number(args.maxResults || 10)));
      const res = await fetch(
        `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=${maxResults}`,
        { headers: { Authorization: bearerToken } }
      );
      if (!res.ok) {
        return { error: `Tasks HTTP ${res.status}` };
      }
      const data = await res.json();
      const tasks = (data.items || []).map((t: Record<string, unknown>) => ({
        title: t.title,
        notes: t.notes,
        due: t.due,
      }));
      return { tasks };
    }

    if (name === 'google_drive_search') {
      const query = String(args.query || '').trim();
      const qClause = query
        ? `trashed = false and name contains '${query.replace(/'/g, "\\'")}'`
        : 'trashed = false';
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?pageSize=6&q=${encodeURIComponent(
          qClause
        )}&fields=files(id,name,mimeType,webViewLink)`,
        { headers: { Authorization: bearerToken } }
      );
      if (!res.ok) {
        return { error: `Drive HTTP ${res.status}` };
      }
      const data = await res.json();
      return { files: data.files || [] };
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Workspace request failed' };
  }

  return { error: 'Unknown tool' };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '8mb' }));

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/nexus/interpret', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'No hay una clave GEMINI_API_KEY configurada en Secrets para interpretación inteligente.',
      });
      return;
    }

    try {
      const { transcript, wakeWord, modes, routines, apps } = req.body as {
        transcript: string;
        wakeWord?: string;
        modes?: Array<{ id: string; name: string; voiceCommand: string; description: string }>;
        routines?: Array<{ id: string; name: string; voiceCommand: string; enabled: boolean }>;
        apps?: Array<{ id: string; name: string; category: string; keywords: string[] }>;
      };

      if (!transcript || typeof transcript !== 'string') {
        res.status(400).json({ error: 'Se requiere el texto del comando de voz.' });
        return;
      }

      const systemInstruction = `Eres Nexus, un motor de automatización de modos y rutinas por voz en español inspirado en Modos y Rutinas de Samsung.
El usuario acaba de decir un comando de voz (la palabra de activación configurada es "${wakeWord || 'Nexus'}").
Analiza la intención del usuario y decide una de estas opciones:
1. "activate_mode": Si el comando coincide semánticamente con activar uno de los modos existentes. Devuelve su "targetId".
2. "deactivate_mode": Si el usuario pide desactivar el modo actual o volver al modo normal.
3. "run_routine": Si el comando coincide semánticamente con una rutina existente. Devuelve su "targetId".
4. "ad_hoc_actions": Si el usuario pide ejecutar una o más acciones directas (abrir apps, cambiar brillo, volumen, Wi-Fi, Bluetooth, No molestar, ahorro de batería, modo oscuro, temporizador o URL).
5. "create_routine": Si el usuario pide crear/guardar una nueva rutina con su voz.
6. "unknown": Si no tiene relación con modos, rutinas, apps ni controles del dispositivo.

Responde siempre en español natural, breve y directo en "spokenReply". Usa únicamente los IDs exactos proporcionados.`;

      const prompt = JSON.stringify({
        comandoUsuario: transcript,
        modosDisponibles: modes || [],
        rutinasDisponibles: routines || [],
        catalogoApps: apps || [],
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              intent: {
                type: Type.STRING,
              },
              targetId: {
                type: Type.STRING,
              },
              spokenReply: {
                type: Type.STRING,
              },
              adHocActions: {
                type: Type.ARRAY,
                items: actionSchema,
              },
              suggestedRoutine: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  voiceCommand: { type: Type.STRING },
                  spokenResponse: { type: Type.STRING },
                  actions: {
                    type: Type.ARRAY,
                    items: actionSchema,
                  },
                },
                required: ['name', 'voiceCommand', 'spokenResponse', 'actions'],
              },
            },
            required: ['intent', 'spokenReply'],
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      res.json(JSON.parse(text));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al interpretar el comando con Gemini.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/nexus/suggest-routine', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'No hay una clave GEMINI_API_KEY configurada en Secrets para generar rutinas con IA.',
      });
      return;
    }

    try {
      const { description, wakeWord, apps } = req.body as {
        description: string;
        wakeWord?: string;
        apps?: Array<{ id: string; name: string; category: string }>;
      };

      if (!description || typeof description !== 'string') {
        res.status(400).json({ error: 'Describe qué quieres que haga la rutina.' });
        return;
      }

      const systemInstruction = `Eres el diseñador de rutinas de Nexus. Convierte la descripción en español del usuario en una rutina estructurada con:
- name: Nombre breve y claro
- voiceCommand: Frase simple personalizada (ej. "${wakeWord || 'Nexus'}, hora de estudiar" o frase directa)
- spokenResponse: Confirmación hablada breve en español
- actions: Lista ordenada de acciones concretas usando exclusivamente los tipos permitidos y los appId del catálogo.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({ descripcion: description, catalogoApps: apps || [] }),
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              voiceCommand: { type: Type.STRING },
              spokenResponse: { type: Type.STRING },
              actions: {
                type: Type.ARRAY,
                items: actionSchema,
              },
            },
            required: ['name', 'voiceCommand', 'spokenResponse', 'actions'],
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      res.json(JSON.parse(text));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al generar la rutina.';
      res.status(500).json({ error: message });
    }
  });

  // Full Native Gemini Assistant Endpoint with Google Search, URL Context, Function Calling, Screen Vision & Workspace
  app.post('/api/nexus/assistant', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'No hay una clave GEMINI_API_KEY configurada en Secrets para el asistente Gemini.',
      });
      return;
    }

    try {
      const bearerToken = req.headers.authorization || null;
      const {
        message,
        history,
        screenContext,
        screenImageBase64,
        nexusContext,
      } = req.body as {
        message: string;
        history?: Array<{ role: 'user' | 'model'; text: string }>;
        screenContext?: string;
        screenImageBase64?: string;
        nexusContext?: {
          wakeWord?: string;
          hasGoogleAuth?: boolean;
          activeModeName?: string;
          deviceState?: Record<string, unknown>;
          modes?: Array<{ id: string; name: string }>;
          routines?: Array<{ id: string; name: string }>;
          apps?: Array<{ id: string; name: string; category: string }>;
          offlineTracks?: Array<{ id: string; title: string; artist: string }>;
        };
      };

      if (!message || typeof message !== 'string') {
        res.status(400).json({ error: 'Escribe o di tu consulta para Nexus.' });
        return;
      }

      const systemInstruction = `Eres ${nexusContext?.wakeWord || 'Nexus'}, un asistente inteligente nativo impulsado por Gemini integrado con Modos, Rutinas, Control del Dispositivo, Música Offline y Google Workspace (Calendar, Gmail, Tasks, Drive), además de Búsqueda de Google y análisis de URLs y pantalla.
Fecha actual: ${new Date().toISOString()}.
Estado actual de Nexus: ${JSON.stringify(nexusContext || {})}
Contexto visible en pantalla: ${screenContext || 'Pantalla principal de Nexus'}

Reglas importantes:
1. Responde siempre en español natural, claro, útil y conciso.
2. Si el usuario pregunta por información actualizada en internet o noticias, usa la herramienta googleSearch. Si menciona una URL, usa urlContext.
3. Si el usuario pide abrir una app, activar un modo/rutina, cambiar brillo/volumen/Wi-Fi/Bluetooth/No molestar/tema oscuro, poner un temporizador o reproducir su música descargada, invoca la función nexus_control_device o nexus_run_mode_or_routine.
4. Si el usuario pide ver su calendario, correos, tareas o archivos de Drive, llama a las funciones google_*_list/search correspondientes. Si el usuario no está conectado (USER_NOT_CONNECTED), indícale amablemente que pulse "Conectar Google" en el panel de Workspace.
5. Para crear eventos, crear tareas o enviar correos, usa google_calendar_create, google_tasks_create o google_gmail_send; la app pedirá confirmación explícita al usuario antes de enviarlo.
6. Si se adjuntó una captura de pantalla, analiza con precisión lo que se ve en ella para responder la pregunta del usuario.`;

      const userParts: Part[] = [];
      if (screenImageBase64 && typeof screenImageBase64 === 'string') {
        const cleaned = screenImageBase64.replace(/^data:image\/\w+;base64,/, '');
        userParts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: cleaned,
          },
        });
      }
      userParts.push({ text: message });

      const contents: Content[] = [
        ...(history || []).slice(-6).map((h) => ({
          role: h.role,
          parts: [{ text: h.text }],
        })),
        { role: 'user', parts: userParts },
      ];

      const tools = [
        { googleSearch: {} },
        { urlContext: {} },
        { functionDeclarations: assistantFunctionDeclarations },
      ];
      const toolConfig = { includeServerSideToolInvocations: true };

      const clientActions: Array<Record<string, unknown>> = [];
      const pendingMutations: Array<Record<string, unknown>> = [];
      const groundingLinks: Array<{ title: string; uri: string }> = [];

      let finalResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools,
          toolConfig,
        },
      });

      const extractGrounding = (resp: typeof finalResponse) => {
        const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks as
          | Array<{ web?: { uri?: string; title?: string } }>
          | undefined;
        if (chunks) {
          for (const ch of chunks) {
            if (ch.web?.uri) {
              if (!groundingLinks.some((g) => g.uri === ch.web!.uri)) {
                groundingLinks.push({
                  title: ch.web.title || ch.web.uri,
                  uri: ch.web.uri,
                });
              }
            }
          }
        }
      };

      extractGrounding(finalResponse);

      // Multi-turn tool resolution loop
      for (let step = 0; step < 4; step += 1) {
        const fnCalls = finalResponse.functionCalls;
        const previousContent = finalResponse.candidates?.[0]?.content;
        if (!fnCalls || fnCalls.length === 0 || !previousContent) {
          break;
        }

        const fnResponses: Part[] = [];
        for (const call of fnCalls) {
          const callArgs = (call.args || {}) as Record<string, unknown>;
          let resultPayload: Record<string, unknown> = { ok: true };

          if (call.name === 'nexus_control_device' || call.name === 'nexus_run_mode_or_routine') {
            clientActions.push({ name: call.name, args: callArgs });
            resultPayload = { executed: true, details: callArgs };
          } else if (
            call.name === 'google_calendar_create' ||
            call.name === 'google_gmail_send' ||
            call.name === 'google_tasks_create'
          ) {
            pendingMutations.push({
              id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: call.name,
              args: callArgs,
            });
            resultPayload = {
              queuedForUserConfirmation: true,
              message: 'Presentado al usuario para su confirmación explícita antes de guardar/enviar.',
            };
          } else if (
            call.name === 'google_calendar_list' ||
            call.name === 'google_gmail_list' ||
            call.name === 'google_tasks_list' ||
            call.name === 'google_drive_search'
          ) {
            resultPayload = await executeReadWorkspaceTool(call.name, callArgs, bearerToken);
          }

          fnResponses.push({
            functionResponse: {
              id: call.id,
              name: call.name || '',
              response: resultPayload,
            },
          });
        }

        contents.push(previousContent);
        contents.push({ role: 'user', parts: fnResponses });

        finalResponse = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools,
            toolConfig,
          },
        });
        extractGrounding(finalResponse);
      }

      res.json({
        reply: (finalResponse.text || 'Acción procesada.').trim(),
        clientActions,
        pendingMutations,
        groundingLinks,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Error al procesar la solicitud con Gemini.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Nexus server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
