import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (state: string) => void;
type Handler = (error: unknown, isFatal?: boolean) => void;
type Batch = {
  key: string;
  install: string;
  session: string;
  platform: string;
  runtime: string;
  version: string;
  events: { type: string; name?: string; status?: string; detail?: string; value?: number; n: number; ts: number }[];
};

const app = vi.hoisted(() => ({ listeners: new Set<Listener>() }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: {
    addEventListener: (_: string, cb: Listener) => {
      app.listeners.add(cb);
      return { remove: () => app.listeners.delete(cb) };
    },
  },
}));

const disk = new Map<string, string>();
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
let globalHandler: Handler;
const defaultHandler = vi.fn<Handler>();

const load = () => import('@/lib/analytics');
const batches = (): Batch[] => fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as Batch);
const names = () => batches().flatMap((b) => b.events.map((e) => e.name ?? e.type));
const emit = (state: string) => app.listeners.forEach((cb) => cb(state));
const settle = () => vi.advanceTimersByTimeAsync(10_000);

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubEnv('EXPO_PUBLIC_MAYWIND_KEY', 'pk_test');
  disk.clear();
  app.listeners.clear();
  fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
  defaultHandler.mockReset();
  globalHandler = defaultHandler;
  vi.stubGlobal('ErrorUtils', {
    getGlobalHandler: () => globalHandler,
    setGlobalHandler: (h: Handler) => {
      globalHandler = h;
    },
  });
  vi.mocked(AsyncStorage.getItem).mockImplementation(async (k) => disk.get(k) ?? null);
  vi.mocked(AsyncStorage.setItem).mockImplementation(async (k, v) => void disk.set(k, v));
  vi.mocked(AsyncStorage.removeItem).mockImplementation(async (k) => void disk.delete(k));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('off', () => {
  it('sends nothing and creates no identifier until it is turned on', async () => {
    const a = await load();
    await a.setAnalyticsEnabled(false);
    a.track('screen:home');
    globalHandler(new Error('boom'), true);
    emit('background');
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(disk.size).toBe(0);
  });

  it('is unavailable without a key, even when switched on', async () => {
    vi.stubEnv('EXPO_PUBLIC_MAYWIND_KEY', '');
    const a = await load();
    expect(a.analyticsAvailable()).toBe(false);
    await a.setAnalyticsEnabled(true);
    a.track('scan:complete');
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(disk.size).toBe(0);
  });
});

describe('on', () => {
  it('sends events in the shape Maywind documents', async () => {
    const a = await load();
    await a.setAnalyticsEnabled(true);
    a.track('screen:home');
    a.track('scan:complete');
    await settle();
    expect(fetchMock.mock.calls[0]![0]).toBe('https://in.maywind.app/v1/e?k=pk_test');
    const [batch] = batches();
    expect(Object.keys(batch!).sort()).toEqual(['events', 'install', 'key', 'platform', 'runtime', 'session', 'version']);
    expect(batch).toMatchObject({ key: 'pk_test', platform: 'ios', runtime: 'app' });
    expect(batch!.install).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(batch!.events.map((e) => [e.type, e.name, e.n])).toEqual([
      ['session_start', undefined, 0],
      ['design', 'screen:home', 1],
      ['design', 'scan:complete', 2],
    ]);
  });

  it('keeps events through a failed send and delivers each once', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const a = await load();
    await a.setAnalyticsEnabled(true);
    await settle();
    a.track('screen:dex');
    await settle();
    expect(batches()[1]!.events.map((e) => e.n)).toEqual([0, 1]);
    a.track('screen:me');
    await settle();
    expect(batches()[2]!.events.map((e) => e.n)).toEqual([2]);
  });

  it('closes the session in the background and starts a new one after five minutes', async () => {
    const a = await load();
    await a.setAnalyticsEnabled(true);
    emit('background');
    await vi.advanceTimersByTimeAsync(0);
    expect(names()).toEqual(['session_start', 'session_end']);
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    emit('active');
    await settle();
    const sent = batches();
    expect(sent[1]!.events[0]!.type).toBe('session_start');
    expect(sent[1]!.session).not.toBe(sent[0]!.session);
  });

  it('saves a fatal error before the app goes down and sends it on the next launch', async () => {
    const first = await load();
    await first.setAnalyticsEnabled(true);
    globalHandler(new TypeError('boom'), true);
    await vi.advanceTimersByTimeAsync(0);
    expect(defaultHandler).toHaveBeenCalledOnce();

    vi.resetModules();
    globalHandler = defaultHandler;
    const second = await load();
    await second.setAnalyticsEnabled(true);
    await settle();
    const error = batches().flatMap((b) => b.events).find((e) => e.type === 'error');
    expect(error).toMatchObject({ name: 'TypeError: boom', status: 'critical' });
  });
});

describe('off again', () => {
  it('stops at once, drops the queue and forgets the identifier', async () => {
    const a = await load();
    await a.setAnalyticsEnabled(true);
    await settle();
    const before = batches()[0]!.install;
    fetchMock.mockClear();

    a.track('screen:map');
    await a.setAnalyticsEnabled(false);
    a.track('screen:dex');
    emit('background');
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(disk.size).toBe(0);

    await a.setAnalyticsEnabled(true);
    await settle();
    expect(names()).toEqual(['session_start']);
    expect(batches()[0]!.install).not.toBe(before);
  });

  it('aborts a request that is under way and does not retry it', async () => {
    let signal: AbortSignal | null | undefined;
    fetchMock.mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          signal = init.signal;
          signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const a = await load();
    await a.setAnalyticsEnabled(true);
    await settle();
    await a.setAnalyticsEnabled(false);
    await settle();
    expect(signal?.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(disk.size).toBe(0);
  });

  it('wins when it is flipped off while still starting', async () => {
    const a = await load();
    const starting = a.setAnalyticsEnabled(true);
    await a.setAnalyticsEnabled(false);
    await starting;
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(disk.size).toBe(0);
  });
});

describe('scrubbing', () => {
  it.each([
    ['Cannot open file:///var/mobile/Containers/Data/Application/AB-12/Documents/photos/anna.jpg', /anna|mobile|AB-12/],
    ['ENOENT /data/user/0/app.critterboard/files/catch photos/wasp.jpg', /app\.critterboard|wasp|photos/],
    ['Download failed https://example.com/x?token=abc', /example|abc/],
    ['No bug named "Apis mellifera" for \'Krzysztof\'', /Apis|Krzysztof/],
    ['bad point 52.2297, 21.0122', /52|21/],
    ['mail anna@example.com', /anna/],
  ])('cleans "%s"', async (message, leak) => {
    const { scrubMessage } = await load();
    expect(scrubMessage(message)).not.toMatch(leak);
  });

  it('keeps an ordinary message readable and short', async () => {
    const { scrubMessage } = await load();
    expect(scrubMessage('undefined is not a function')).toBe('undefined is not a function');
    expect(scrubMessage('x '.repeat(500)).length).toBeLessThanOrEqual(300);
  });

  it('keeps only the frames of a stack, without folders', async () => {
    const { scrubStack } = await load();
    const stack = [
      'Error: secret "Anna"',
      'second line about Anna',
      '    at save (/var/containers/Bundle/Application/AB-12/Critterboard.app/main.jsbundle:1:234)',
      'render@/Users/anna/code/app/Home.tsx:10:5',
    ].join('\n');
    expect(scrubStack(stack)).toBe('at save (main.jsbundle:1:234)\nrender@Home.tsx:10:5');
  });

  it('limits a storm of errors', async () => {
    const a = await load();
    await a.setAnalyticsEnabled(true);
    for (let i = 0; i < 50; i++) globalHandler(new Error('again'), false);
    await settle();
    expect(batches().flatMap((b) => b.events).filter((e) => e.type === 'error')).toHaveLength(10);
  });
});
