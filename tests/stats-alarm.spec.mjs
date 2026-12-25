import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());
const ALARM = 'refreshStatsAlarm';
const tokenOf = (user) => `eyJhbGciOiJub25lIn0.${user}.sig`;

test.describe('Moetran Helper Extension - Scheduled Stats Refresh', () => {
  let context;
  let worker;

  // Fake Moetran API: 150 projects over two pages; tokens of "expired*" users are rejected with 401
  const mockApi = () => worker.evaluate(() => {
    self.api = { requests: 0, sentences: 1, fail: null };
    self.fetch = async (input, init = {}) => {
      const url = new URL(String(input));
      if (url.hostname !== 'api.moetran.com') return new Response('', { status: 404 });
      self.api.requests++;
      const user = init.headers.Authorization.split('.')[1];
      if (user.startsWith('expired')) return new Response('{}', { status: 401 });
      if (self.api.fail === 'all') throw new TypeError('Failed to fetch');
      if (url.pathname === '/v1/user/info') return new Response(JSON.stringify({ id: user, name: `user-${user}` }));
      if (url.pathname !== '/v1/user/projects') return new Response('[]');
      const page = Number(url.searchParams.get('page'));
      if (self.api.fail === 'page2' && page === 2) return new Response('', { status: 500 });
      const list = Array.from({ length: page === 1 ? 100 : page === 2 ? 50 : 0 }, (_, i) => ({
        id: `${page}-${i}`, name: 'p', source_count: self.api.sentences, team: { id: '1', name: '种植园' }
      }));
      return new Response(JSON.stringify(list), { headers: { 'x-pagination-count': '150' } });
    };
  });

  test.beforeEach(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--host-resolver-rules=MAP * ~NOTFOUND' // a restarted worker has no fake API yet and must not reach the real one
      ]
    });
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await mockApi();
  });

  test.afterEach(async () => {
    if (context) await context.close();
  });

  const setToken = (user) => context.addCookies([{ name: 'token', value: tokenOf(user), domain: 'moetran.com', path: '/' }]);
  const stored = () => worker.evaluate(() => chrome.storage.local.get(['workStats', 'lastSyncTime', 'userProfile']));
  const requests = () => worker.evaluate(() => self.api.requests);
  const setApi = (changes) => worker.evaluate((c) => Object.assign(self.api, c), changes);
  // Let the real alarm go off now, and wait until the refresh had time to finish
  const fireAlarm = async () => {
    await worker.evaluate((name) => new Promise((resolve) => {
      chrome.alarms.onAlarm.addListener(function done(alarm) {
        if (alarm.name !== name) return;
        chrome.alarms.onAlarm.removeListener(done);
        resolve();
      });
      chrome.alarms.create(name, { when: Date.now(), periodInMinutes: 30 });
    }), ALARM);
    await new Promise((r) => setTimeout(r, 700));
  };
  const signIn = async () => {
    await setToken('A');
    await expect.poll(async () => (await stored()).workStats?.totalSources).toBe(20);
  };
  const stopWorker = async (extensionPage) => {
    const cdp = await context.newCDPSession(extensionPage);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await cdp.send('ServiceWorker.disable');
    await cdp.detach();
  };
  // Only gives access to chrome.*; popup.html would start a refresh of its own
  const openExtensionPage = async () => {
    const extensionPage = await context.newPage();
    await extensionPage.goto(worker.url().replace('background.js', 'img/icon.png'));
    return extensionPage;
  };

  test('The alarm refreshes the cached stats', async () => {
    await signIn();
    const before = await stored();
    await setApi({ sentences: 2 });
    await fireAlarm();
    const after = await stored();
    expect(after.workStats.totalSources).toBe(40);
    expect(after.lastSyncTime).toBeGreaterThan(before.lastSyncTime);
  });

  test('Nothing is requested while signed out', async () => {
    await fireAlarm();
    expect(await requests()).toBe(0);
  });

  test('A failed refresh keeps the previous data', async () => {
    await signIn();
    const before = await stored();
    for (const fail of ['all', 'page2']) {
      await setApi({ fail, sentences: 2, requests: 0 });
      await fireAlarm();
      expect(await requests()).toBeGreaterThan(0);
      expect(await stored()).toEqual(before);
    }
    await setApi({ fail: null });
    await fireAlarm();
    expect((await stored()).workStats).toMatchObject({ totalSources: 40, plantationProjects: 150 });
  });

  test('A rejected token is not tried again until the user signs in', async () => {
    await setToken('expired');
    await expect.poll(requests).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 500));

    await setApi({ requests: 0 });
    await fireAlarm();
    expect(await requests()).toBe(0);

    // The service worker sleeps between two alarms and must still know
    const extensionPage = await openExtensionPage();
    await stopWorker(extensionPage);
    await extensionPage.evaluate(() => chrome.runtime.sendMessage({ type: 'GET_CACHED_STATS' }));
    expect(await worker.evaluate(() => typeof self.api)).toBe('undefined');
    await mockApi();
    await fireAlarm();
    expect(await requests()).toBe(0);
    expect(JSON.stringify(await worker.evaluate(() => chrome.storage.session.get(null)))).not.toContain('eyJ');

    await signIn();
    await setApi({ sentences: 2 });
    await fireAlarm();
    expect((await stored()).workStats.totalSources).toBe(40);
  });

  test('A lost alarm is created again, an existing one keeps its schedule', async () => {
    const extensionPage = await openExtensionPage();
    const getAlarm = () => extensionPage.evaluate((name) => chrome.alarms.get(name), ALARM);
    const wake = () => extensionPage.evaluate(() => chrome.runtime.sendMessage({ type: 'GET_CACHED_STATS' }));
    await expect.poll(async () => (await getAlarm())?.periodInMinutes).toBe(30);

    const { scheduledTime } = await getAlarm();
    await stopWorker(extensionPage);
    await wake();
    await extensionPage.waitForTimeout(500);
    expect((await getAlarm()).scheduledTime).toBe(scheduledTime);

    await extensionPage.evaluate((name) => chrome.alarms.clear(name), ALARM);
    await stopWorker(extensionPage);
    await wake();
    await expect.poll(async () => (await getAlarm())?.periodInMinutes).toBe(30);
  });
});
