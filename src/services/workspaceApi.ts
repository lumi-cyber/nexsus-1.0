export interface WorkspaceEvent {
  id: string;
  summary: string;
  start: string;
  end?: string;
  location?: string;
  htmlLink?: string;
}

export interface WorkspaceEmail {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface WorkspaceTask {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: string;
}

export interface WorkspaceDriveFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export async function listUpcomingEvents(token: string): Promise<WorkspaceEvent[]> {
  const timeMin = new Date().toISOString();
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
    timeMin
  )}&singleEvents=true&orderBy=startTime&maxResults=8`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('No se pudieron cargar los eventos de Google Calendar.');
  }
  const data = await res.json();
  return (data.items || []).map((item: Record<string, unknown>) => {
    const startObj = item.start as { dateTime?: string; date?: string } | undefined;
    const endObj = item.end as { dateTime?: string; date?: string } | undefined;
    return {
      id: String(item.id || ''),
      summary: String(item.summary || 'Sin título'),
      start: startObj?.dateTime || startObj?.date || '',
      end: endObj?.dateTime || endObj?.date,
      location: item.location ? String(item.location) : undefined,
      htmlLink: item.htmlLink ? String(item.htmlLink) : undefined,
    };
  });
}

export async function createCalendarEvent(
  token: string,
  payload: { summary: string; startIso: string; endIso: string; description?: string }
): Promise<WorkspaceEvent> {
  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: payload.summary,
      description: payload.description,
      start: { dateTime: payload.startIso },
      end: { dateTime: payload.endIso },
    }),
  });
  if (!res.ok) {
    throw new Error('No se pudo crear el evento en Google Calendar.');
  }
  const item = await res.json();
  return {
    id: item.id,
    summary: item.summary,
    start: item.start?.dateTime || item.start?.date || payload.startIso,
    htmlLink: item.htmlLink,
  };
}

export async function listRecentEmails(token: string, query = ''): Promise<WorkspaceEmail[]> {
  const qParam = query ? `&q=${encodeURIComponent(query)}` : '';
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=6${qParam}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!listRes.ok) {
    throw new Error('No se pudieron consultar los correos de Gmail.');
  }
  const listData = await listRes.json();
  const messages: Array<{ id: string }> = listData.messages || [];

  const details = await Promise.all(
    messages.slice(0, 6).map(async (m) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!msgRes.ok) return null;
      const msgData = await msgRes.json();
      const headers: Array<{ name: string; value: string }> = msgData.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: m.id,
        subject: getHeader('Subject') || '(Sin asunto)',
        from: getHeader('From') || 'Desconocido',
        date: getHeader('Date') || '',
        snippet: msgData.snippet || '',
      } as WorkspaceEmail;
    })
  );

  return details.filter((item): item is WorkspaceEmail => item !== null);
}

export async function sendGmailMessage(
  token: string,
  payload: { to: string; subject: string; body: string }
): Promise<void> {
  const rawLines = [
    `To: ${payload.to}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(payload.subject)))}?=`,
    '',
    payload.body,
  ];
  const raw = btoa(unescape(encodeURIComponent(rawLines.join('\r\n'))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });
  if (!res.ok) {
    throw new Error('No se pudo enviar el correo por Gmail.');
  }
}

export async function listGoogleTasks(token: string): Promise<WorkspaceTask[]> {
  const res = await fetch(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=10',
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw new Error('No se pudieron cargar las tareas de Google Tasks.');
  }
  const data = await res.json();
  return (data.items || []).map((t: Record<string, unknown>) => ({
    id: String(t.id || ''),
    title: String(t.title || 'Sin título'),
    notes: t.notes ? String(t.notes) : undefined,
    due: t.due ? String(t.due) : undefined,
    status: String(t.status || 'needsAction'),
  }));
}

export async function createGoogleTask(
  token: string,
  payload: { title: string; notes?: string }
): Promise<WorkspaceTask> {
  const res = await fetch('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: payload.title,
      notes: payload.notes,
    }),
  });
  if (!res.ok) {
    throw new Error('No se pudo crear la tarea en Google Tasks.');
  }
  const data = await res.json();
  return {
    id: data.id,
    title: data.title,
    notes: data.notes,
    status: data.status,
  };
}

export async function searchDriveFiles(token: string, query = ''): Promise<WorkspaceDriveFile[]> {
  const qClause = query
    ? `trashed = false and name contains '${query.replace(/'/g, "\\'")}'`
    : 'trashed = false';
  const url = `https://www.googleapis.com/drive/v3/files?pageSize=8&q=${encodeURIComponent(
    qClause
  )}&fields=files(id,name,mimeType,webViewLink,modifiedTime)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('No se pudieron consultar los archivos de Google Drive.');
  }
  const data = await res.json();
  return data.files || [];
}
