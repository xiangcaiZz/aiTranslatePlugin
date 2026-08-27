import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateTokens, chunkItems } from '../../src/shared/chunker.js';

test('estimateTokens 对中文按 1 字 1 token 估算', () => {
  assert.equal(estimateTokens('中文'), 2);
  assert.ok(estimateTokens('hello world') < 10);
});

test('chunkItems 按 token 上限分批且保持顺序与 ID', () => {
  const items = [
    { id: 't0', text: 'a'.repeat(4000) },
    { id: 't1', text: '短文本' },
    { id: 't2', text: 'b'.repeat(4000) }
  ];
  const chunks = chunkItems(items, 1000);
  assert.ok(chunks.length >= 2);
  assert.deepEqual(chunks.flat().map((i) => i.id), ['t0', 't1', 't2']);
});

test('chunkItems 空数组返回空数组', () => {
  assert.deepEqual(chunkItems([], 1000), []);
});
