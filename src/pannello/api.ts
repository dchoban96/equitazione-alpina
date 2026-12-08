// Talks to the Pannello API (worker/pannello.js) and keeps the session.

const API: string =
  import.meta.env.PUBLIC_PANNELLO_API || (import.meta.env.DEV ? 'http://localhost:8787' : '');

const KEY = 'pannello.session';

export interface Session {
  email: string;
  session: string;
}

export function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s?.session ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the session lasts until the tab closes */
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Preview builds (demo branches) have no API: the panel runs as a "prova" on this
 *  browser, reading the content built with the site and never publishing. */
export const DEMO = !API && import.meta.env.MODE === 'preview';
export const DEMO_SESSION: Session = { email: 'prova', session: 'prova' };

export const apiConfigured = () => Boolean(API) || DEMO;

export async function api<T>(
  path: string,
  opts: { method?: string; body?: unknown; raw?: string; session?: string } = {},
): Promise<T> {
  if (DEMO) {
    if (path === '/content') {
      const r = await fetch('/pannello/prova.json');
      if (!r.ok) throw new ApiError('Contenuti della prova non trovati.', r.status);
      return r.json();
    }
    if (path === '/status') return { status: 'unknown' } as T;
    throw new ApiError('Questa è una prova del pannello: non si pubblica niente.', 0);
  }
  if (!API) throw new ApiError('Il pannello non è ancora collegato al suo servizio.', 0);
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: opts.method || (opts.body || opts.raw ? 'POST' : 'GET'),
      headers: {
        ...(opts.body || opts.raw ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.session ? { Authorization: `Bearer ${opts.session}` } : {}),
      },
      // raw: a body already in JSON (a photo, sent as is)
      body: opts.raw ?? (opts.body ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new ApiError('Nessuna connessione. Controlla la rete e riprova.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Errore ${res.status}`, res.status);
  return data as T;
}
