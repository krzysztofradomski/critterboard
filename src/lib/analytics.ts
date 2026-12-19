/**
 * Opt-in usage statistics and error reports, sent to Maywind (maywind.app).
 *
 * Maywind has no React Native SDK and its web SDK needs `localStorage` and `document`, so this
 * speaks its documented HTTP contract (https://maywind.app/docs/events/) directly. This file is the
 * only place that does. What is sent, and why, is in `docs/modules/analytics.md`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { AppState, Platform } from 'react-native';

import type { RouteName } from '@/navigation/routes';
import appJson from '../../app.json';

const ENDPOINT = 'https://in.maywind.app/v1/e';
const STORE = 'critterboard:analytics';
// Limits from Maywind's contract.
const FLUSH_MS = 10_000;
const NEW_SESSION_MS = 5 * 60_000;
const MAX_BATCH = 100;
const MAX_QUEUE = 500;
const MAX_MESSAGE = 300;
const MAX_STACK = 4000;
const MAX_ERRORS_PER_SESSION = 10;

/** Every usage event there is. Never put a species, a name, a place or typed text in one. */
export type UsageEvent = `screen:${RouteName}` | 'scan:complete';

type Payload = {
  type: 'session_start' | 'session_end' | 'design' | 'error';
  name?: string;
  value?: number;
  status?: 'error' | 'critical';
  detail?: string;
};
/** Queued with its number, time, session and app version. */
type Queued = Payload & { n: number; ts: number; s: string; v: string };
type Saved = { install: string; queue: Queued[] };

let on = false;
/** Goes up on every switch, so a start that was overtaken by "off" can tell. */
let run = 0;
let install: string | null = null;
let queue: Queued[] = [];
let session = { id: '', n: 0, errors: 0, startedAt: 0 };
let hiddenAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let request: AbortController | null = null;
let appState: { remove: () => void } | null = null;
let hooked = false;

function apiKey(): string {
  // Expo inlines only this literal expression into production bundles; don't alias it.
  return process.env.EXPO_PUBLIC_MAYWIND_KEY ?? '';
}

/** False in a build without a key: nothing can be sent, whatever the setting says. */
export const analyticsAvailable = (): boolean => apiKey() !== '';

async function save(): Promise<void> {
  if (!on || !install) return;
  const saved: Saved = { install, queue };
  await AsyncStorage.setItem(STORE, JSON.stringify(saved)).catch(() => undefined);
}

function push(e: Payload): void {
  if (!on) return;
  queue.push({ ...e, n: session.n++, ts: Date.now(), s: session.id, v: appJson.expo.version });
  queue = queue.slice(-MAX_QUEUE);
  void save();
  timer ??= setTimeout(() => void flush(), FLUSH_MS);
}

function startSession(): void {
  session = { id: randomUUID(), n: 0, errors: 0, startedAt: Date.now() };
  push({ type: 'session_start' });
}

async function flush(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  const first = queue[0];
  if (!on || !install || request || !first) return;
  // One session and one version per batch.
  const end = queue.findIndex((e) => e.s !== first.s || e.v !== first.v);
  const batch = queue.slice(0, Math.min(end < 0 ? queue.length : end, MAX_BATCH));
  const mine = new AbortController();
  request = mine;
  let delivered = false;
  try {
    const res = await fetch(`${ENDPOINT}?k=${encodeURIComponent(apiKey())}`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      signal: mine.signal,
      body: JSON.stringify({
        key: apiKey(),
        install,
        session: first.s,
        platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'other',
        runtime: Platform.OS === 'web' ? 'browser' : 'app',
        version: first.v,
        events: batch.map(({ s: _s, v: _v, ...e }) => e),
      }),
    });
    // Anything else 4xx is a refusal for good: retrying would fail the same way.
    delivered = res.status < 500 && res.status !== 429;
  } catch {
    // Offline: the events stay queued and go with the next ones.
  }
  if (request !== mine) return; // switched off meanwhile
  request = null;
  if (!delivered) return;
  queue = queue.filter((e) => !batch.includes(e));
  await save();
  if (queue.length > 0) await flush();
}

function onAppState(state: string): void {
  if (state === 'background') {
    hiddenAt = Date.now();
    push({ type: 'session_end', value: hiddenAt - session.startedAt });
    void flush();
  } else if (state === 'active' && hiddenAt && Date.now() - hiddenAt > NEW_SESSION_MS) {
    hiddenAt = 0;
    startSession();
  }
}

/** Report uncaught JS errors, then hand them to whatever handled them before. */
function hookErrors(): void {
  if (hooked || typeof ErrorUtils === 'undefined') return; // no ErrorUtils on web
  hooked = true;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    if (!on) return previous(error, isFatal);
    reportError(error, isFatal ?? false);
    // A fatal error ends the app: write it down first, so it goes out on the next launch.
    void save().finally(() => previous(error, isFatal));
  });
}

function reportError(error: unknown, fatal: boolean): void {
  if (session.errors++ >= MAX_ERRORS_PER_SESSION) return;
  const { name, message, stack } = error instanceof Error ? error : new Error(String(error));
  push({
    type: 'error',
    name: scrubMessage(`${name}: ${message}`),
    status: fatal ? 'critical' : 'error',
    detail: scrubStack(stack ?? '') || undefined,
  });
}

/**
 * The only switch. Until it is called with `true` nothing is stored or sent and no identifier
 * exists; `false` cancels the request under way and deletes the queue and the identifier.
 */
export async function setAnalyticsEnabled(next: boolean): Promise<void> {
  const enable = next && analyticsAvailable();
  if (enable && on) return;
  const mine = ++run;
  on = enable;
  if (!enable) {
    if (timer) clearTimeout(timer);
    timer = null;
    request?.abort();
    request = null;
    appState?.remove();
    appState = null;
    queue = [];
    install = null;
    await AsyncStorage.removeItem(STORE).catch(() => undefined);
    return;
  }
  hiddenAt = 0;
  startSession();
  appState = AppState.addEventListener('change', onAppState);
  hookErrors();
  const saved = await AsyncStorage.getItem(STORE)
    .then((raw) => (raw ? (JSON.parse(raw) as Saved) : null))
    .catch(() => null); // unreadable: start afresh
  if (mine !== run) return; // switched off while reading
  install = saved?.install ?? randomUUID();
  queue = [...(saved?.queue ?? []), ...queue];
  await save();
}

export function track(event: UsageEvent): void {
  push({ type: 'design', name: event });
}

/** Error text can quote anything, so what could be personal goes: quotes, links, paths, emails, coordinates. */
export function scrubMessage(message: string): string {
  return message
    .slice(0, 2 * MAX_MESSAGE)
    .replace(/"[^"]*"?|'[^']*'?|`[^`]*`?|“[^”]*”?/g, '<text>')
    .replace(/[a-z][a-z0-9+.-]*:\/\/.*/gi, '<url>')
    .replace(/(?:[a-z]:)?[\\/][^\\/\s].*/gi, '<path>') // to the end: a path may hold spaces
    .replace(/\S+@\S+/g, '<email>')
    .replace(/-?\d+[.,]\d+/g, '<number>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE);
}

/** Keeps the lines that are stack frames, each with its file name but not its folders. */
export function scrubStack(stack: string): string {
  return stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^at .*:\d+(:\d+)?\)?$|^[^\s@]*@.*:\d+(:\d+)?$/.test(line))
    .map((line) => line.replace(/([(@]|^at )[^()@]*[\\/]/, '$1'))
    .join('\n')
    .slice(0, MAX_STACK);
}
