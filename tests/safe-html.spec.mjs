import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());
const PROBE = `<img src="x" onerror="document.documentElement.setAttribute('data-probe','1')">`;

const WEBLIO_HTML = `<!DOCTYPE html><html><body><div id="main"><div class="kiji">
  <h2 class="midashigo ant-modal-mask">たのしい</h2>
  <p style="position:fixed;inset:0">意味の<b>説明</b><ruby>楽<rt>たの</rt></ruby></p>
  <table><tr><td colspan="2">活用</td></tr></table>
  <a id="rel" href="/content/%E6%A1%9C">桜</a>
  <a id="abs" href="https://ja.wikipedia.org/wiki/桜">百科</a>
  <a id="frag" href="#note-1">[1]</a>
  <a id="bad" href="javascript:document.documentElement.setAttribute('data-probe','1')">不正</a>
  <a id="bad2" href=" JaVa&#10;Script:alert(1)">不正2</a>
  <img alt="外字" src="//cdn.weblio.jp/e7/a.png" width="20">
  <img alt="外部" src="https://tracker.example/a.png">
  ${PROBE}
  <svg onload="document.documentElement.setAttribute('data-probe','1')"><circle r="1"/></svg>
  <iframe srcdoc="<script>1</script>"></iframe>
  <form action="https://tracker.example"><input name="q">フォーム内の本文</form>
  <div style="display: none">隠しテキスト</div>
  <div style="visibility:hidden">隠しテキスト</div>
</div></div></body></html>`;

test.describe('Moetran Helper Extension - Safe HTML Rendering', () => {
  let context;
  let worker;

  test.beforeAll(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  });

  test.afterAll(async () => {
    if (context) await context.close();
  });

  test('Weblio entries keep their content but drop scripts, handlers and unsafe links', async () => {
    const page = await context.newPage();
    await page.goto('https://moetran.com', { waitUntil: 'domcontentloaded' });
    await page.locator('#mt-floating-trigger-btn').click({ timeout: 10000 });
    await page.locator('#mt-action-jdict').click();
    await worker.evaluate((html) => {
      const realFetch = self.fetch;
      self.fetch = (url, ...rest) => String(url).includes('weblio.jp')
        ? Promise.resolve(new Response(html, { status: 200 }))
        : realFetch(url, ...rest);
    }, WEBLIO_HTML);

    await page.locator('#mt-jdict-tabs [data-dict-type="ja"]').click();
    await page.locator('#mt-jdict-input').fill('楽しい');
    await page.locator('#mt-jdict-input').press('Enter');

    const card = page.locator('#mt-jdict-body .mt-jdict-card');
    await expect(card).toContainText('意味の説明');
    await page.waitForTimeout(500);

    await expect(page.locator('html')).not.toHaveAttribute('data-probe', '1');
    await expect(card.locator('svg, iframe, form, input, script')).toHaveCount(0);
    await expect(card.locator('[style], [onerror], [onload], [id]')).toHaveCount(0);
    await expect(card).not.toContainText('隠しテキスト');

    await expect(card.locator('.midashigo')).toHaveClass('midashigo');
    await expect(card.locator('b')).toHaveText('説明');
    await expect(card.locator('rt')).toHaveText('たの');
    await expect(card.locator('td')).toHaveAttribute('colspan', '2');
    await expect(card).toContainText('フォーム内の本文');

    await expect(card.getByText('桜', { exact: true })).toHaveAttribute('href', 'https://www.weblio.jp/content/%E6%A1%9C');
    await expect(card.getByText('百科', { exact: true })).toHaveAttribute('href', /^https:\/\/ja\.wikipedia\.org\/wiki\//);
    await expect(card.getByText('[1]', { exact: true })).toHaveAttribute('href', /^https:\/\/www\.weblio\.jp\/content\/.+#note-1$/);
    await expect(card.locator('a[href]')).toHaveCount(3);
    for (const link of await card.locator('a[href]').all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    await expect(card.getByAltText('外部')).toHaveCount(0);
    await expect(card.getByAltText('外字')).toHaveAttribute('src', 'https://cdn.weblio.jp/e7/a.png');
    await expect(page.locator('#mt-jdict-body .mt-jdict-link-btn')).toHaveAttribute('href', /^https:\/\/www\.weblio\.jp\/content\//);
    await page.close();
  });

  const openPopup = async (data) => {
    await worker.evaluate(async (d) => {
      self.fetch = () => Promise.reject(new Error('offline'));
      await chrome.storage.local.clear();
      await chrome.storage.local.set(d);
    }, data);
    const page = await context.newPage();
    await page.goto(worker.url().replace('background.js', 'popup.html'));
    return page;
  };

  const project = {
    id: 'a" data-injected="1', name: 'p', fullTitle: `<b data-injected="1">组</b> - "项目" & ${PROBE}`,
    isPlantation: true, sourceCount: 10, translatedCount: 5, checkedCount: 2, translationProgress: 50, proofreadProgress: 20
  };
  const stats = { totalProjects: 1, plantationProjects: 1, projectList: [project], lastRefreshedAt: Date.now() };

  test('Popup shows project, user and role names as plain text', async () => {
    const page = await openPopup({
      workStats: stats,
      userProfile: { name: `<i data-injected="1">用户</i>`, teamRole: `<u data-injected="1">成员</u>`, avatar: `x" data-injected="1` }
    });
    await expect(page.locator('.project-name')).toHaveText(project.fullTitle);
    await expect(page.locator('.project-name')).toHaveAttribute('title', project.fullTitle);
    await expect(page.locator('.clickable-project-card')).toHaveAttribute('data-project-id', project.id);
    await expect(page.locator('#user-name-text')).toContainText('<i data-injected="1">用户</i>');
    await expect(page.locator('.user-role-badge')).toHaveText('<u data-injected="1">成员</u>');
    await expect(page.locator('#user-avatar-text img.icon-light')).toHaveCount(1);

    await page.locator('#btn-toggle-diagnostic').click();
    await page.locator('#btn-run-diagnostic').click();
    await expect(page.locator('.diag-output')).toContainText('诊断完成');
    await expect(page.locator('.diag-output')).toContainText('<i data-injected="1">用户</i>');
    await expect(page.locator('[data-injected]')).toHaveCount(0);
    await page.close();
  });

  test('Popup only accepts avatars from expected sources', async () => {
    const blockedRequests = [];
    context.on('request', (r) => { if (r.url().includes('tracker.example')) blockedRequests.push(r.url()); });
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    for (const [avatar, accepted] of [
      [png, true],
      ['https://tracker.example/a.png', false],
      ['https://moetran.com.tracker.example/a.png', false],
      ['data:text/html,<p>x</p>', false]
    ]) {
      const page = await openPopup({ workStats: stats, userProfile: { name: '用户', avatar } });
      await expect(page.locator('.user-role-badge')).toBeVisible();
      await expect(page.locator('#user-avatar-text img.icon-light')).toHaveCount(accepted ? 0 : 1);
      if (accepted) await expect(page.locator('#user-avatar-text img')).toHaveAttribute('src', avatar);
      await page.close();
    }
    expect(blockedRequests).toEqual([]);
  });
});
