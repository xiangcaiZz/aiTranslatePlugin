import test from 'node:test';
import assert from 'node:assert/strict';
import { translateBatch, testConnection } from '../../src/shared/translator.js';

const okSettings = { baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', targetLang: 'zh-CN', jsonMode: true };

function fakeApi(handler) {
  return { async callChatCompletion(opts) { return handler(opts); } };
}

test('缓存命中时不调用 API', async () => {
  let calls = 0;
  const api = fakeApi(async () => { calls++; return { ok: true, content: '["译"]', error: null }; });
  const cache = {
    async get(url, text) { return text === '已缓存' ? '缓存的译文' : null; },
    async set() {}
  };
  const results = await translateBatch({
    items: [{ id: 'a', text: '已缓存' }, { id: 'b', text: '未缓存' }],
    pageUrl: 'u', targetLang: 'zh-CN', settings: okSettings, cache, api
  });
  assert.equal(calls, 1);
  assert.equal(results.find((r) => r.id === 'a').translated, '缓存的译文');
  assert.equal(results.find((r) => r.id === 'b').ok, true);
});

test('分块后译文按 ID 对齐', async () => {
  const api = fakeApi(async ({ texts }) => ({
    ok: true,
    content: JSON.stringify(texts.map((t) => `译:${t.slice(0, 3)}`)),
    error: null
  }));
  const items = [
    { id: 't0', text: '甲'.repeat(1200) },
    { id: 't1', text: '乙'.repeat(1200) }
  ];
  const results = await translateBatch({ items, pageUrl: 'u', targetLang: 'zh-CN', settings: okSettings, cache: null, api });
  assert.equal(results[0].ok, true);
  assert.equal(results[0].translated, '译:甲甲甲');
  assert.equal(results[1].translated, '译:乙乙乙');
});

test('限流后重试成功', async () => {
  let n = 0;
  const api = fakeApi(async () => {
    n++;
    if (n === 1) return { ok: false, content: null, error: { kind: 'rate_limit', message: 'x', retryAfter: 0 } };
    return { ok: true, content: '["好"]', error: null };
  });
  const results = await translateBatch({ items: [{ id: 'a', text: '你好' }], pageUrl: 'u', targetLang: 'zh-CN', settings: okSettings, cache: null, api });
  assert.equal(n, 2);
  assert.equal(results[0].ok, true);
  assert.equal(results[0].translated, '好');
});

test('auth 错误不重试直接失败', async () => {
  let n = 0;
  const api = fakeApi(async () => { n++; return { ok: false, content: null, error: { kind: 'auth', message: 'bad key' } }; });
  const results = await translateBatch({ items: [{ id: 'a', text: '你好' }], pageUrl: 'u', targetLang: 'zh-CN', settings: okSettings, cache: null, api });
  assert.equal(n, 1);
  assert.equal(results[0].ok, false);
  assert.equal(results[0].error.kind, 'auth');
});

test('部分失败时保留成功项', async () => {
  const api = fakeApi(async ({ texts }) => {
    if (texts[0].includes('BAD')) return { ok: false, content: null, error: { kind: 'server', message: 'x', retryAfter: 0 } };
    return { ok: true, content: JSON.stringify(texts.map((t) => `好:${t}`)), error: null };
  });
  const results = await translateBatch({
    items: [{ id: 'bad', text: 'BAD' + '甲'.repeat(1200) }, { id: 'good', text: '乙'.repeat(1200) }],
    pageUrl: 'u', targetLang: 'zh-CN', settings: okSettings, cache: null, api
  });
  assert.equal(results.find((r) => r.id === 'bad').ok, false);
  assert.equal(results.find((r) => r.id === 'good').ok, true);
});

test('取消时标记为 cancelled', async () => {
  const ctrl = new AbortController();
  ctrl.abort();
  const api = fakeApi(async () => ({ ok: true, content: '["x"]', error: null }));
  const results = await translateBatch({ items: [{ id: 'a', text: '你好' }], pageUrl: 'u', targetLang: 'zh-CN', settings: okSettings, cache: null, api, signal: ctrl.signal });
  assert.equal(results[0].ok, false);
  assert.equal(results[0].error.kind, 'cancelled');
});

test('testConnection 成功与失败消息', async () => {
  const okApi = fakeApi(async () => ({ ok: true, content: '["hello"]', error: null }));
  assert.deepEqual(await testConnection(okSettings, { api: okApi }), { ok: true, message: '连接成功' });
  const badApi = fakeApi(async () => ({ ok: false, content: null, error: { kind: 'auth', message: 'x' } }));
  assert.deepEqual(await testConnection(okSettings, { api: badApi }), { ok: false, message: 'API Key 无效' });
});




test('onProgress 逐批返回该批结果', async () => {
  const api = fakeApi(async ({ texts }) => ({
    ok: true,
    content: JSON.stringify(texts.map((t) => `好:${t.slice(0, 2)}`)),
    error: null
  }));
  const progress = [];
  await translateBatch({
    items: [
      { id: 'a', text: '甲'.repeat(1200) },
      { id: 'b', text: '乙'.repeat(1200) }
    ],
    pageUrl: 'u', targetLang: 'zh-CN', settings: okSettings, cache: null, api,
    onProgress: (p) => progress.push(p)
  });
  assert.ok(progress.length >= 2, '应至少上报两批');
  const flat = progress.flatMap((p) => p.results.map((r) => r.id));
  assert.deepEqual([...new Set(flat)].sort(), ['a', 'b']);
  for (const p of progress) {
    assert.ok(p.results.every((r) => r.ok === true), '每批结果都应标记 ok');
  }
});
