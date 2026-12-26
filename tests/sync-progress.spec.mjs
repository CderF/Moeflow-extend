import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());

test.describe('Moetran Helper Extension - Manual Sync Progress', () => {
  let context;
  let worker;
  let popup;

  test.beforeEach(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--host-resolver-rules=MAP * ~NOTFOUND'
      ]
    });
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await context.addCookies([{ name: 'token', value: 'eyJhbGciOiJub25lIn0.u.sig', domain: 'moetran.com', path: '/' }]);

    // Fake Moetran (3 team pages, 6 mangas) and Feishu. Requests of a held step wait for release().
    await worker.evaluate(async () => {
      self.writes = 0;
      self.held = {};
      self.waiting = [];
      self.release = (step, count = Infinity) => {
        const mine = self.waiting.filter((w) => w.step === step).slice(0, count);
        self.waiting = self.waiting.filter((w) => !mine.includes(w));
        if (count === Infinity) self.held[step] = false;
        for (const w of mine) w.resolve();
      };
      const gate = (step) => self.held[step] ? new Promise((resolve) => self.waiting.push({ step, resolve })) : null;
      const team = { id: '6500669ca33c76075e705f00', name: '种植园' };
      const project = (n) => ({ id: String(n).repeat(24), name: '第1话', project_set: { name: `manga-${n}` }, source_count: 1, team });
      const json = (body, headers) => new Response(JSON.stringify(body), { status: 200, headers });
      self.fetch = async (input, init = {}) => {
        const url = new URL(String(input));
        if (url.hostname === 'api.moetran.com') {
          if (url.pathname.startsWith('/v1/teams/') && url.pathname.endsWith('/projects')) {
            const page = Number(url.searchParams.get('page'));
            if (page > 1) await gate('projects');
            return json([project(page * 2 - 1), project(page * 2)], { 'x-pagination-count': '6' });
          }
          if (url.pathname === '/v1/user/projects') return json([1, 2, 3].map(project));
          if (url.pathname.endsWith('/users')) {
            await gate('members');
            return json([]);
          }
          return json([]);
        }
        if (url.pathname.includes('tenant_access_token')) return json({ code: 0, tenant_access_token: 't', expire: 7200 });
        if (url.pathname.includes('/records/batch_')) {
          self.writes++;
          await gate('write');
          if (self.failWrites?.some((w) => url.pathname.endsWith(w))) return json({ code: 1254, msg: 'no permission' });
          const { records } = JSON.parse(init.body);
          return json({ code: 0, data: { records: records.map((r, i) => ({ record_id: `r${self.writes}-${i}` })) } });
        }
        if (url.pathname.endsWith('/fields')) {
          const names = ['漫画名', '最新话数', '当前进行话数', '状态', '图源', '参与人员 1', '参与人员 2', '参与人员 3', '参与人员 4', '最后编辑日期'];
          return json({ code: 0, data: { items: names.map((n) => ({ field_name: n, type: 1 })) } });
        }
        await gate('table');
        // manga-1 already has a row, all others are created
        return json({ code: 0, data: { items: [{ record_id: 'r1', fields: { 漫画名: 'manga-1' } }], has_more: false } });
      };
      await chrome.storage.local.set({ feishuConfig: { appId: 'a', appSecret: 'b', appToken: 'c', tableId: 'd' } });
    });
    popup = await openPopup();
  });

  test.afterEach(async () => {
    if (context) await context.close();
  });

  const openPopup = async () => {
    const page = await context.newPage();
    page.dialogs = [];
    page.on('dialog', (d) => { page.dialogs.push(d.type()); d.accept(); });
    await page.goto(worker.url().replace('background.js', 'popup.html'));
    return page;
  };
  const recent = () => popup.locator('#btn-sync-feishu');
  const bulk = () => popup.locator('#btn-bulk-sync-plantation');
  const reason = () => popup.locator('#sync-feishu-reason');
  const hold = (...steps) => worker.evaluate((s) => { for (const step of s) self.held[step] = true; }, steps);
  const release = (step, count) => worker.evaluate(([s, c]) => self.release(s, c), [step, count]);
  const writes = () => worker.evaluate(() => self.writes);
  const stored = () => popup.evaluate(async () => (await chrome.storage.session.get('manualSync')).manualSync);
  const settle = () => new Promise((r) => setTimeout(r, 500));

  // Walk through every step of a running sync, checking the text and that the bar only grows
  const expectSteps = async (button, members) => {
    let last = -1;
    const at = async (text) => {
      await expect(button()).toHaveText(text);
      const width = await button().evaluate((el) => parseFloat(el.style.getPropertyValue('--sync-progress')));
      expect(width).toBeGreaterThan(last);
      last = width;
    };
    await at('读取项目 1/3');
    await release('projects', 1);
    await at('读取项目 2/3');
    await release('projects');
    await at(`获取成员 0/${members}`);
    await release('members', 1);
    await at(`获取成员 1/${members}`);
    await release('members');
    await at('读取飞书表格');
    await release('table');
    await at('写入飞书');
    await release('write');
  };

  test('Recent sync shows each step and keeps the result until a click', async () => {
    await hold('projects', 'members', 'table', 'write');
    await recent().click();
    await expect(bulk()).toBeDisabled();
    await expect(recent()).toBeDisabled();
    await expectSteps(recent, 3);
    await expect(recent()).toHaveText('同步成功');
    await expect(recent()).toHaveClass(/is-sync-success/);
    await expect(bulk()).toBeEnabled();
    await expect(bulk()).toHaveText('初始全量导入');
    await new Promise((r) => setTimeout(r, 4500));
    await expect(recent()).toHaveText('同步成功');

    await popup.locator('header').first().click();
    await expect(recent()).toHaveText('更新进度');
    await expect(recent()).not.toHaveClass(/is-sync/);
  });

  test('Bulk import shows each step, and reopening the popup shows it again', async () => {
    await hold('projects', 'members', 'table', 'write');
    await popup.locator('#btn-toggle-feishu-config').click();
    await bulk().click();
    await expect(bulk()).toHaveText('读取项目 1/3');
    await popup.close();
    popup = await openPopup();
    await expect(bulk()).toBeVisible();
    await expect(recent()).toBeDisabled();
    await expectSteps(bulk, 6);
    await expect(bulk()).toHaveText('同步成功');
    await expect(recent()).toHaveText('更新进度');
  });

  test('Clicking the result button only resets it', async () => {
    await recent().click();
    await expect(recent()).toHaveText('同步成功');
    const before = await writes();
    await recent().click();
    await expect(recent()).toHaveText('更新进度');
    await settle();
    expect(await writes()).toBe(before);
    await recent().click();
    await expect(recent()).toHaveText('同步成功');
    expect(await writes()).toBeGreaterThan(before);
  });

  test('Clicking another button resets the result and still works', async () => {
    await recent().click();
    await expect(recent()).toHaveText('同步成功');
    await popup.locator('#btn-toggle-feishu-config').click();
    await expect(recent()).toHaveText('更新进度');
    await expect(bulk()).toBeVisible();
  });

  test('A result already seen is gone when the popup is reopened', async () => {
    await recent().click();
    await expect(recent()).toHaveText('同步成功');
    await expect.poll(stored).toBeUndefined();
    await popup.close();
    popup = await openPopup();
    await settle();
    await expect(recent()).toHaveText('更新进度');
  });

  test('A result that arrived while the popup was closed is shown once', async () => {
    await hold('write');
    await recent().click();
    await expect(recent()).toHaveText('写入飞书');
    await popup.close();
    await release('write');
    await expect.poll(() => worker.evaluate(async () => (await chrome.storage.session.get('manualSync')).manualSync?.status)).toBe('done');

    popup = await openPopup();
    await expect(recent()).toHaveText('同步成功');
    await expect.poll(stored).toBeUndefined();
    await popup.close();
    popup = await openPopup();
    await settle();
    await expect(recent()).toHaveText('更新进度');
  });

  test('A failure shows its reason next to the button without a dialog', async () => {
    await worker.evaluate(() => { self.failWrites = ['batch_update', 'batch_create']; });
    await recent().click();
    await expect(recent()).toHaveText('同步失败');
    await expect(recent()).toHaveClass(/is-sync-failed/);
    await expect(reason()).toContainText('no permission');
    expect(popup.dialogs).toEqual([]);
    await popup.locator('header').first().click();
    await expect(recent()).toHaveText('更新进度');
    await expect(reason()).toBeHidden();
  });

  test('Missing Feishu settings are reported as a failure', async () => {
    await worker.evaluate(() => chrome.storage.local.remove('feishuConfig'));
    await recent().click();
    await expect(recent()).toHaveText('同步失败');
    await expect(reason()).toContainText('未配置飞书');
  });

  test('A partly failed sync shows how many were written and why', async () => {
    await worker.evaluate(() => { self.failWrites = ['batch_create']; });
    await popup.locator('#btn-toggle-feishu-config').click();
    await bulk().click();
    await expect(bulk()).toHaveText('已同步 1/6');
    await expect(popup.locator('#bulk-sync-reason')).toContainText('no permission');
    await expect(reason()).toBeHidden();
    expect(popup.dialogs).toEqual(['confirm']);
  });

  test('A sync waiting for an automatic one is shown as queued', async () => {
    await hold('table');
    await popup.evaluate((id) => { chrome.runtime.sendMessage({ type: 'SYNC_PROJECT_TO_FEISHU', url: `https://moetran.com/dashboard/projects/${id}` }); }, '1'.repeat(24));
    await expect.poll(() => worker.evaluate(() => self.waiting.length)).toBe(1);
    await recent().click();
    await expect(recent()).toHaveText('排队中');
    await release('table');
    await expect(recent()).toHaveText('同步成功');
  });

  const stopWorker = async (page) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await cdp.detach();
  };

  for (const reopened of [false, true]) {
    test(`A stopped background is reported in ${reopened ? 'a reopened' : 'the same'} popup`, async () => {
      await hold('write');
      await recent().click();
      await expect(recent()).toHaveText('写入飞书');
      if (reopened) {
        await popup.close();
        popup = await openPopup();
        await expect(recent()).toHaveText('写入飞书');
      }
      await stopWorker(popup);
      await expect(recent()).toHaveText('同步中断，请重试');
      await expect(recent()).toHaveClass(/is-sync-failed/);
      await expect(recent()).toBeEnabled();
    });
  }

  test('A background stopped while the popup was closed is reported on opening', async () => {
    await hold('write');
    await recent().click();
    await expect(recent()).toHaveText('写入飞书');
    const blank = await context.newPage();
    await popup.close();
    await stopWorker(blank);
    popup = await openPopup();
    await expect(recent()).toHaveText('同步中断，请重试');
  });
});
