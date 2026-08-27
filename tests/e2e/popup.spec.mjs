import { test, expect } from './fixtures.mjs';
import { extensionUrl } from './helpers/extension.mjs';

test('未配置时提示先去设置', async ({ page, extensionId }) => {
  await page.goto(extensionUrl(extensionId, 'src/popup/popup.html'));
  await expect(page.getByTestId('popup-status')).toHaveText('请先在设置页配置 API');
  await expect(page.getByTestId('translateBtn')).toBeDisabled();
});

test('配置后弹窗显示未翻译且按钮可用', async ({ context, page, extensionId }) => {
  const opt = await context.newPage();
  await opt.goto(extensionUrl(extensionId, 'src/options/options.html'));
  await opt.getByTestId('baseUrl').fill('http://127.0.0.1:8787/v1');
  await opt.getByTestId('apiKey').fill('sk-test-valid');
  await opt.getByTestId('model').fill('mock-model');
  await opt.getByTestId('saveBtn').click();
  await expect(opt.getByTestId('status')).toHaveText('已保存');
  await opt.close();

  await page.goto(extensionUrl(extensionId, 'src/popup/popup.html'));
  await expect(page.getByTestId('popup-status')).toHaveText('未翻译');
  await expect(page.getByTestId('translateBtn')).toBeEnabled();
});
