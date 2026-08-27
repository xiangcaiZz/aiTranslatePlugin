import { test, expect } from './fixtures.mjs';
import { extensionUrl } from './helpers/extension.mjs';

async function configure(page, extensionId, { apiKey = 'sk-test-valid' } = {}) {
  await page.goto(extensionUrl(extensionId, 'src/options/options.html'));
  await page.getByTestId('baseUrl').fill('http://127.0.0.1:8787/v1');
  await page.getByTestId('apiKey').fill(apiKey);
  await page.getByTestId('model').fill('mock-model');
  await page.getByTestId('saveBtn').click();
  await expect(page.getByTestId('status')).toHaveText('已保存');
}

test('保存并回显设置', async ({ page, extensionId }) => {
  await configure(page, extensionId);
  await page.reload();
  await expect(page.getByTestId('baseUrl')).toHaveValue('http://127.0.0.1:8787/v1');
  await expect(page.getByTestId('model')).toHaveValue('mock-model');
  await expect(page.getByTestId('targetLang')).toHaveValue('zh-CN');
});

test('测试连接成功', async ({ page, extensionId }) => {
  await configure(page, extensionId);
  await page.getByTestId('testBtn').click();
  await expect(page.getByTestId('status')).toHaveText('连接成功');
});

test('无效 Key 提示', async ({ page, extensionId }) => {
  await configure(page, extensionId, { apiKey: 'sk-wrong' });
  await page.getByTestId('testBtn').click();
  await expect(page.getByTestId('status')).toHaveText('API Key 无效');
});
