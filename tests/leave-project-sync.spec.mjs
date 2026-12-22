import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());
const PROJECT_A = 'a'.repeat(24);
const PROJECT_B = 'b'.repeat(24);
const projectUrl = (id) => `https://moetran.com/dashboard/projects/${id}`;

test.describe('Moetran Helper Extension - Sync On Leaving A Project', () => {
  let context;
  let worker;
  let page;

  test.beforeEach(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    await context.route('https://moetran.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body><div id="root"></div></body></html>' }));
    await context.addCookies([{ name: 'token', value: 'eyJhbGciOiJub25lIn0.u.sig', domain: 'moetran.com', path: '/' }]);
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');

    // Fake Moetran and Feishu APIs; every row written to the table is recorded by manga name
    await worker.evaluate(async ([a, b]) => {
      self.written = [];
      const team = { id: '6500669ca33c76075e705f00', name: '种植园' };
      const project = (id, manga) => ({ id, name: '第1话', project_set: { name: manga }, source_count: 1, team });
      const json = (body) => new Response(JSON.stringify(body), { status: 200 });
      self.fetch = async (input, init = {}) => {
        const url = new URL(String(input));
        if (url.hostname === 'api.moetran.com') {
          return json(url.pathname.startsWith('/v1/teams/') ? [project(a, 'manga-A'), project(b, 'manga-B')] : []);
        }
        if (url.pathname.includes('tenant_access_token')) return json({ code: 0, tenant_access_token: 't', expire: 7200 });
        if (url.pathname.includes('/records/batch_')) {
          const { records } = JSON.parse(init.body);
          for (const r of records) self.written.push(r.fields['漫画名']);
          return json({ code: 0, data: { records: records.map((r, i) => ({ record_id: `r${self.written.length}-${i}`, fields: r.fields })) } });
        }
        if (url.pathname.endsWith('/fields')) {
          const names = ['漫画名', '最新话数', '当前进行话数', '状态', '图源', '参与人员'];
          return json({ code: 0, data: { items: names.map((n) => ({ field_name: n, type: 1 })), has_more: false } });
        }
        return json({ code: 0, data: { items: [], has_more: false } });
      };
      await chrome.storage.local.set({ userToken: 'eyJhbGciOiJub25lIn0.u.sig', feishuConfig: { appId: 'a', appSecret: 'b', appToken: 'c', tableId: 'd' } });
    }, [PROJECT_A, PROJECT_B]);

    page = await context.newPage();
    await page.goto(projectUrl(PROJECT_A));
    await expect(page.locator('#mt-floating-trigger-btn')).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async () => {
    if (context) await context.close();
  });

  const written = () => worker.evaluate(() => self.written);
  const expectWritten = async (names) => {
    await expect.poll(written).toEqual(names);
    await new Promise((r) => setTimeout(r, 1000));
    expect(await written()).toEqual(names);
  };
  const go = (url) => page.evaluate((u) => history.pushState({}, '', u), url);

  test('Switching tabs, minimizing or reloading does not sync', async () => {
    // Playwright keeps every page visible, so report the change inside the content script's own world
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://moetran.com/*' });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          for (const state of ['hidden', 'visible', 'hidden']) {
            Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
            document.dispatchEvent(new Event('visibilitychange'));
          }
        }
      });
    });
    await expectWritten([]);
    await page.reload();
    await expectWritten([]);
  });

  test('Closing the page syncs once', async () => {
    await page.close();
    await expectWritten(['manga-A']);
  });

  test('Leaving inside the site syncs each project once', async () => {
    await go(`${projectUrl(PROJECT_A)}/setting`);
    await expectWritten([]);
    await go(projectUrl(PROJECT_B));
    await expectWritten(['manga-A']);
    await go('/dashboard/projects');
    await expectWritten(['manga-A', 'manga-B']);
    await page.close();
    await expectWritten(['manga-A', 'manga-B']);
  });

  test('Translating an image still counts as working on the project', async () => {
    await go(`/image-translator/${'c'.repeat(24)}-${'d'.repeat(24)}`);
    await expectWritten([]);
    await page.goto('about:blank');
    await expectWritten(['manga-A']);
  });

  test('Closing the page is noticed while the service worker is asleep', async () => {
    const popup = await context.newPage();
    await popup.goto(worker.url().replace('background.js', 'popup.html'));
    const tracked = () => popup.evaluate(async () => Object.values((await chrome.storage.session.get('openProjects')).openProjects || {}));
    await expect.poll(tracked).toEqual([PROJECT_A]);

    const cdp = await context.newCDPSession(popup);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await page.close();
    await expect.poll(tracked).toEqual([]);
    await cdp.send('ServiceWorker.disable');
    await cdp.detach();
  });

  test('The manual sync button still syncs', async () => {
    await page.locator('#mt-floating-trigger-btn').click();
    await page.locator('#mt-action-stats').click();
    await page.locator('#mt-sync-feishu-btn').click();
    await expectWritten(['manga-A']);
  });
});
