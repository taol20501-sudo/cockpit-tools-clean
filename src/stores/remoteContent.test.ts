import assert from 'node:assert/strict';
import test from 'node:test';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { deferred } from '../../tests/helpers/reactHookHarness';
import { useRemoteConfigStore as config } from './useRemoteConfigStore';
import { useSponsorStore as sponsors } from './useSponsorStore';
import { useTopRightAdStore as notices } from './useTopRightAdStore';

test.beforeEach(() => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  config.setState(config.getInitialState());
  sponsors.setState(sponsors.getInitialState());
  notices.setState(notices.getInitialState());
});
test.afterEach(() => {
  clearMocks();
  Reflect.deleteProperty(globalThis, 'localStorage');
  Reflect.deleteProperty(globalThis, 'window');
});

test('Clean ignores sponsor feeds and never imports their routes, even on forced refresh', async () => {
  const calls: string[] = [];
  mockIPC(command => {
    calls.push(command);
    return { sponsorModule: { enabled: true, entryVisible: true, sponsors: [] } };
  });
  for (const force of [false, true]) {
    assert.deepEqual(await sponsors.getState().fetchState(force), { sponsorModule: null });
    assert.equal(sponsors.getState().state.sponsorModule, null);
  }
  assert.deepEqual(calls, []);
});

test('Clean discards old ad banners on refresh without fetching or saving replacements', async () => {
  const key = 'agtools.top_right_ad_state.cache.v1';
  const saved = new Map([[key, JSON.stringify({ state: { ad: { id: 'old' } } })]]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (name: string) => saved.get(name) ?? null,
    setItem: (name: string, value: string) => saved.set(name, value),
    removeItem: (name: string) => saved.delete(name),
  } });
  const calls: string[] = [];
  mockIPC(command => {
    calls.push(command);
    return { ads: [{ id: 'new' }] };
  });
  await Promise.all([notices.getState().fetchState(), notices.getState().forceRefreshState()]);
  assert.deepEqual(notices.getState().state, { ad: null, ads: [] });
  assert.equal(saved.has(key), false);
  assert.deepEqual(calls, []);
});

test('a stale cached config cannot replace a forced refresh and errors return the last usable interval', async () => {
  const delayed = deferred<unknown>();
  const started = deferred<void>();
  let reads = 0;
  mockIPC(command => {
    if (command === 'remote_config_cached_routes') return null;
    if (command === 'remote_config_force_refresh') return { hiddenPlatformIds: ['kiro'], refreshIntervalMs: 90000 };
    if (command === 'remote_config_get_state' && ++reads === 1) {
      started.resolve();
      return delayed.promise;
    }
    throw Error('offline');
  });
  const old = config.getState().fetchState();
  await started.promise;
  await config.getState().fetchState(true);
  delayed.resolve({ hiddenPlatformIds: [] });
  await old;
  assert.deepEqual(config.getState().hiddenPlatformIds, ['kiro']);
  const result = await config.getState().fetchState();
  assert.equal(result.refreshIntervalMs, 90000);
  assert.match(config.getState().lastError ?? '', /offline/);
});

test('concurrent update checks join the forced config read instead of superseding it', async () => {
  let requests = 0;
  mockIPC(command => {
    if (command === 'remote_config_cached_routes') return null;
    requests++;
    assert.equal(command, 'remote_config_force_refresh');
    return { version: 'current' };
  });
  const one = config.getState().fetchState(true);
  const two = config.getState().fetchState(false);
  const three = config.getState().fetchState(true);
  for (const result of await Promise.all([one, two, three])) assert.equal(result.version, 'current');
  assert.equal(requests, 1);
});
