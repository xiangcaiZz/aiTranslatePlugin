import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTranslations } from '../../src/shared/parser.js';

test('解析干净 JSON 数组', () => {
  const r = parseTranslations('["你好","世界"]', 2);
  assert.equal(r.ok, true);
  assert.deepEqual(r.translations, ['你好', '世界']);
});

test('解析被围栏包裹的输出', () => {
  const r = parseTranslations('```json\n["a"]\n```', 1);
  assert.equal(r.ok, true);
  assert.deepEqual(r.translations, ['a']);
});

test('长度不符或含非字符串时失败', () => {
  assert.equal(parseTranslations('["a","b"]', 3).ok, false);
  assert.equal(parseTranslations('[1,2]', 2).ok, false);
});

test('无 JSON 时失败', () => {
  assert.equal(parseTranslations('这不是 JSON', 1).ok, false);
});
