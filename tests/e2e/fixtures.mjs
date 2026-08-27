import { test as base, chromium } from '@playwright/test';
import path from 'node:path';

const pathToExtension = path.resolve('.');

// 说明：Playwright 自带 Chromium 在该机器上因 Windows SxS 运行库问题无法启动；
// 正式版 Chrome 已移除命令行侧载扩展的开关，因此使用已安装的 Edge（Chromium 内核）。
export const test = base.extend({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'msedge',
      args: [
        `--disable-extensions-except=${pathToExtension}`,
        `--load-extension=${pathToExtension}`
      ]
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) serviceWorker = await context.waitForEvent('serviceworker');
    await use(serviceWorker.url().split('/')[2]);
  }
});

export const expect = test.expect;
