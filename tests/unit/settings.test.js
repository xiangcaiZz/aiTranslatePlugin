import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, validateSettings } from '../../src/shared/settings.js';

test('normalizeSettings 用默认值补齐缺失字段', () => {
  const s = normalizeSettings(undefined);
  assert.equal(s.baseUrl, 'https://api.openai.com/v1');
  assert.equal(s.targetLang, 'zh-CN');
  assert.equal(s.jsonMode, true);
});

test('normalizeSettings 保留显式值', () => {
  const s = normalizeSettings({ baseUrl: 'http://a/v1', model: 'deepseek-chat', jsonMode: false });
  assert.equal(s.baseUrl, 'http://a/v1');
  assert.equal(s.model, 'deepseek-chat');
  assert.equal(s.jsonMode, false);
});

test('validateSettings save 模式要求地址与模型', () => {
  const r = validateSettings({ baseUrl: 'api.com', model: '', apiKey: '', targetLang: 'zh-CN', jsonMode: true }, { mode: 'save' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.baseUrl);
  assert.ok(r.errors.model);
});

test('validateSettings test 模式额外要求 API Key', () => {
  const r = validateSettings({ baseUrl: 'https://x/v1', model: 'm', apiKey: '', targetLang: 'zh-CN', jsonMode: true }, { mode: 'test' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.apiKey);
});
