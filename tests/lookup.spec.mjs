import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());

const SOURCES = [
  { id: 'moji', name: 'MOJi', panel: 'jdict', tab: '[data-dict-type="cjjc"]' },
  { id: 'weblio', name: 'Weblio', panel: 'jdict', tab: '[data-dict-type="ja"]' },
  { id: 'moegirl', name: '萌娘百科', panel: 'mwiki', tab: '[data-wiki-type="moegirl"]' },
  { id: 'pixiv', name: 'Pixiv', panel: 'mwiki', tab: '[data-wiki-type="pixiv"]' }
];

test.describe('Moetran Helper Extension - Dictionary And Meme Wiki Lookups', () => {
  let context;
  let worker;
  let page;

  test.beforeAll(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    await context.route('https://moetran.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' }));
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');

    // Fake sources: self.mode[source] is "ok", "missing", "hang", "error" or "detail-error"; self.delay[query] is in ms
    await worker.evaluate(() => {
      self.mode = {};
      self.delay = {};
      self.timeouts = [];
      const realTimeout = AbortSignal.timeout.bind(AbortSignal);
      AbortSignal.timeout = (ms) => {
        self.timeouts.push(ms);
        return realTimeout(Math.min(ms, 400));
      };
      const wait = (ms, signal) => new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); });
      });
      const json = (data) => new Response(JSON.stringify(data));

      self.fetch = async (input, init = {}) => {
        const url = new URL(String(input));
        const source = ['moji', 'weblio', 'moegirl', 'pixiv'].find((s) => url.hostname.includes(s));
        if (!source) return new Response('', { status: 404 });
        const mode = self.mode[source] || 'ok';
        const isDetail = url.pathname.endsWith('/detailInfo');
        const query = url.searchParams.get('text') || url.searchParams.get('search') || url.searchParams.get('query')
          || url.searchParams.get('wordId') || decodeURIComponent(url.pathname.split('/').pop());

        if (mode === 'hang') await wait(60000, init.signal);
        if (self.delay[query] && !isDetail) await wait(self.delay[query]);
        if (mode === 'error') return new Response('', { status: 500 });

        if (source === 'moji') {
          if (isDetail) {
            return mode === 'detail-error' ? new Response('', { status: 500 }) : json({ word: { spell: `moji:${query}` } });
          }
          return json({ word: { list: mode === 'missing' ? [] : [{ targetId: query, title: query }] } });
        }
        if (source === 'moegirl') {
          return new Response(mode === 'missing'
            ? '<title>搜索结果 - 萌娘百科</title><script>{"wgCanonicalSpecialPageName":"Search"}</script><h1 id="firstHeading">搜索结果</h1>'
            : `<script>{"wgCanonicalSpecialPageName":false}</script><h1 id="firstHeading">moegirl:${query}</h1>`);
        }
        if (mode === 'missing') {
          return new Response(`<meta property="og:title" content="${query}"/><meta property="og:description" content="サイト説明"/><div id="main">404</div>`, { status: 404 });
        }
        return new Response(source === 'weblio'
          ? `<div id="main"><div class="kiji">weblio:${query}</div></div>`
          : `<meta property="og:title" content="pixiv:${query}"/>`);
      };
    });

    page = await context.newPage();
    await page.goto('https://moetran.com/dashboard');
    await expect(page.locator('#mt-floating-trigger-btn')).toBeVisible({ timeout: 10000 });
  });

  test.beforeEach(async () => {
    await worker.evaluate(() => { self.mode = {}; self.delay = {}; self.timeouts = []; });
  });

  test.afterAll(async () => {
    if (context) await context.close();
  });

  const setMode = (id, mode) => worker.evaluate(([i, m]) => { self.mode[i] = m; }, [id, mode]);
  const body = (panel) => page.locator(`#mt-${panel}-body`);
  const openTab = async ({ panel, tab }) => {
    await page.evaluate((p) => {
      document.querySelectorAll('.mt-jdict-modal, .mt-mwiki-modal').forEach((m) => m.classList.remove('mt-active'));
      document.getElementById(`mt-${p}-modal-box`).classList.add('mt-active');
    }, panel);
    await page.locator(`#mt-${panel}-input`).fill('');
    await page.locator(`#mt-${panel}-tabs ${tab}`).click();
  };
  const search = async (panel, query) => {
    await page.locator(`#mt-${panel}-input`).fill(query);
    await page.locator(`#mt-${panel}-input`).press('Enter');
  };

  for (const source of SOURCES) {
    test(`${source.name}: a stalled request times out and can be retried`, async () => {
      await setMode(source.id, 'hang');
      await openTab(source);
      await search(source.panel, '猫');
      await expect(body(source.panel)).toContainText('超时');
      await expect(body(source.panel)).toContainText(source.name);
      const timeouts = await worker.evaluate(() => self.timeouts);
      expect(timeouts.length).toBeGreaterThan(0);
      expect(Math.max(...timeouts)).toBeLessThanOrEqual(15000);

      await setMode(source.id, 'ok');
      await body(source.panel).getByRole('button', { name: '重试' }).click();
      await expect(body(source.panel)).toContainText(`${source.id}:猫`);
    });

    test(`${source.name}: a missing entry shows 未找到 instead of an error`, async () => {
      await setMode(source.id, 'missing');
      await openTab(source);
      await search(source.panel, '猫');
      await expect(body(source.panel)).toContainText('未找到');
      await expect(body(source.panel)).toContainText('猫');
      await expect(body(source.panel)).not.toContainText('404');
      await expect(body(source.panel).getByRole('link')).toHaveAttribute('href', /^https:\/\//);
    });

    test(`${source.name}: a server error is not reported as 未找到`, async () => {
      await setMode(source.id, 'error');
      await openTab(source);
      await search(source.panel, '猫');
      await expect(body(source.panel).getByRole('button', { name: '重试' })).toBeVisible();
      await expect(body(source.panel)).not.toContainText('未找到');
    });
  }

  test('MOJi: failing word details are not reported as 未找到', async () => {
    await setMode('moji', 'detail-error');
    await openTab(SOURCES[0]);
    await search('jdict', '猫');
    await expect(body('jdict').getByRole('button', { name: '重试' })).toBeVisible();
    await expect(body('jdict')).not.toContainText('未找到');
  });

  for (const [first, second] of [[SOURCES[0], SOURCES[1]], [SOURCES[2], SOURCES[3]]]) {
    test(`${first.name} → ${second.name}: only the last lookup is shown`, async () => {
      await worker.evaluate(() => { self.delay = { '遅い': 300 }; });

      await openTab(first);
      await search(first.panel, '遅い');
      await search(first.panel, '速い');
      await expect(body(first.panel)).toContainText(`${first.id}:速い`);
      await page.waitForTimeout(600);
      await expect(body(first.panel)).toContainText(`${first.id}:速い`);

      await search(first.panel, '遅い');
      await worker.evaluate(() => new Promise((r) => setTimeout(r, 50)));
      await worker.evaluate(() => { self.delay = {}; });
      await page.locator(`#mt-${second.panel}-tabs ${second.tab}`).click();
      await expect(body(first.panel)).toContainText(`${second.id}:遅い`);
      await page.waitForTimeout(600);
      await expect(body(first.panel)).toContainText(`${second.id}:遅い`);
    });

    test(`${first.name} → ${second.name}: switching with an empty input drops the pending lookup`, async () => {
      await worker.evaluate(() => { self.delay = { '遅い': 300 }; });
      await openTab(first);
      await search(first.panel, '遅い');
      await page.locator(`#mt-${first.panel}-input`).fill('');
      await page.locator(`#mt-${second.panel}-tabs ${second.tab}`).click();
      await page.waitForTimeout(600);
      await expect(body(first.panel)).not.toContainText(`${first.id}:`);
      await expect(body(first.panel)).not.toContainText('正在查询');
    });
  }
});
