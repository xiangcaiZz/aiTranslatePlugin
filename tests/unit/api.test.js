import test from 'node:test';
import assert from 'node:assert/strict';
import { callChatCompletion } from '../../src/shared/api.js';

function res(status, body, headers = {}) {
  return {
    status,
    headers: { get: (k) => headers[k] ?? null },
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body)
  };
}

const opts = { baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', targetLang: 'zh-CN', texts: ['你好'] };

test('成功时返回译文内容', async () => {
  const fetchImpl = async () => res(200, { choices: [{ message: { content: '["hello"]' } }] });
  const r = await callChatCompletion({ ...opts, fetchImpl });
  assert.equal(r.ok, true);
  assert.equal(r.content, '["hello"]');
});

test('401 归一化为 auth', async () => {
  const fetchImpl = async () => res(401, { error: {} });
  const r = await callChatCompletion({ ...opts, fetchImpl });
  assert.equal(r.ok, false);
  assert.equal(r.error.kind, 'auth');
});

test('429 携带 Retry-After', async () => {
  const fetchImpl = async () => res(429, {}, { 'retry-after': '3' });
  const r = await callChatCompletion({ ...opts, fetchImpl });
  assert.equal(r.error.kind, 'rate_limit');
  assert.equal(r.error.retryAfter, 3);
});

test('jsonMode 被拒绝时标记 json_mode_rejected', async () => {
  const fetchImpl = async () => res(400, { error: { message: 'response_format' } });
  const r = await callChatCompletion({ ...opts, fetchImpl, jsonMode: true });
  assert.equal(r.error.kind, 'json_mode_rejected');
});

test('网络错误归一化为 network', async () => {
  const fetchImpl = async () => { throw new Error('down'); };
  const r = await callChatCompletion({ ...opts, fetchImpl });
  assert.equal(r.error.kind, 'network');
});

test('响应体非法 JSON 时归一化为 bad_response', async () => {
  const fetchImpl = async () => ({ status: 200, headers: { get: () => null }, json: async () => { throw new Error('bad json'); } });
  const r = await callChatCompletion({ ...opts, fetchImpl });
  assert.equal(r.error.kind, 'bad_response');
});
