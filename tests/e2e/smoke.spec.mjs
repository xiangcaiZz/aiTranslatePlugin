import { test, expect } from './fixtures.mjs';

test('扩展加载且后台 service worker 存在', async ({ extensionId }) => {
  expect(extensionId).toMatch(/^[a-p]{32}$/);
});
