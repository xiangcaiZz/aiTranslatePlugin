import { test, expect } from './fixtures.mjs';
import { extensionUrl } from './helpers/extension.mjs';

const BASE = 'http://127.0.0.1:8787';

async function configure(context, extensionId, { apiKey = 'sk-test-valid' } = {}) {
  const opt = await context.newPage();
  await opt.goto(extensionUrl(extensionId, 'src/options/options.html'));
  await opt.getByTestId('baseUrl').fill(`${BASE}/v1`);
  await opt.getByTestId('apiKey').fill(apiKey);
  await opt.getByTestId('model').fill('mock-model');
  await opt.getByTestId('saveBtn').click();
  await expect(opt.getByTestId('status')).toHaveText('已保存');
  await opt.close();
}

async function fetchCount() {
  const r = await fetch(`${BASE}/count`);
  return (await r.json()).count;
}

test('翻译、还原、重复文本与过滤规则', async ({ context, page, extensionId }) => {
  await configure(context, extensionId);
  await page.goto(`${BASE}/article`);
  const btn = page.locator('#aitrans-float-btn button');
  await expect(btn).toHaveText('翻译此页');
  await btn.click();
  await expect(page.locator('#main p').first()).toContainText('【译】第一段正常文本。');
  await expect(page.locator('#main p').nth(1)).toContainText('【译】第二段正常文本。');
  await expect(page.locator('#main p').filter({ hasText: '【译】重复段落内容。' })).toHaveCount(2);
  await expect(page.locator('#main pre code')).toHaveText('const x = 1;');
  await expect(page.locator('#main p[style="display:none"]')).toHaveText('隐藏文本');
  await expect(page.locator('#main p[translate="no"]')).toHaveText('不翻译的段落');
  await expect(page.locator('#main img')).toHaveAttribute('alt', '【译】图片说明');

  await btn.click();
  await expect(page.locator('#main p').first()).not.toContainText('【译】');

  await btn.click();
  await expect(page.locator('#main p').first()).toContainText('【译】第一段正常文本。');

  const before = await fetchCount();
  await page.reload();
  await expect(btn).toHaveText('翻译此页');
  await btn.click();
  await expect(page.locator('#main p').first()).toContainText('【译】第一段正常文本。');
  const after = await fetchCount();
  expect(after).toBe(before);
});

test('限流后自动重试成功', async ({ context, page, extensionId }) => {
  await configure(context, extensionId);
  await page.goto(`${BASE}/article429`);
  const btn = page.locator('#aitrans-float-btn button');
  await btn.click();
  await expect(page.locator('#main p').first()).toContainText('【译】第一段 TRIGGER_429。');
});

test('坏 JSON 时该批失败、其余成功', async ({ context, page, extensionId }) => {
  await configure(context, extensionId);
  await page.goto(`${BASE}/article-badjson`);
  const btn = page.locator('#aitrans-float-btn button');
  await btn.click();
  await expect(page.locator('#main p').nth(0)).toContainText('【译】第一段正常文本。');
  await expect(page.locator('#main p').nth(2)).toContainText('TRIGGER_BAD_JSON');
  await expect(page.locator('#main p').nth(2)).not.toContainText('【译】');
  await expect(btn).toHaveText('重试失败段落', { timeout: 15000 });
});

test('无效 Key 时保留原文并提示重试', async ({ context, page, extensionId }) => {
  await configure(context, extensionId, { apiKey: 'sk-wrong' });
  await page.goto(`${BASE}/article`);
  const btn = page.locator('#aitrans-float-btn button');
  await btn.click();
  await expect(page.locator('#main p').first()).not.toContainText('【译】');
  await expect(btn).toHaveText('重试失败段落', { timeout: 15000 });
});




