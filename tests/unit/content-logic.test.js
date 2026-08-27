import test from 'node:test';
import assert from 'node:assert/strict';
import { isSkippableText, isSkippableTag, rankCandidates, sliceIntoBatches } from '../../src/content/logic.js';

test('isSkippableText 跳过空白与过短片段', () => {
  assert.equal(isSkippableText('   '), true);
  assert.equal(isSkippableText('a'), true);
  assert.equal(isSkippableText('你好'), false);
});

test('isSkippableTag 跳过代码与表单标签', () => {
  assert.equal(isSkippableTag('CODE'), true);
  assert.equal(isSkippableTag('PRE'), true);
  assert.equal(isSkippableTag('SCRIPT'), true);
  assert.equal(isSkippableTag('P'), false);
});

test('rankCandidates 选择正文密度最高的候选', () => {
  const candidates = [
    { textLen: 300, linkTextLen: 250, pCount: 1 },
    { textLen: 800, linkTextLen: 50, pCount: 6 }
  ];
  assert.equal(rankCandidates(candidates), 1);
});

test('rankCandidates 无合格候选时返回 -1', () => {
  assert.equal(rankCandidates([{ textLen: 10, linkTextLen: 0, pCount: 1 }]), -1);
});

test('sliceIntoBatches 按批次上限切分并保持顺序', () => {
  const entries = [1, 2, 3, 4, 5].map((n) => ({ id: `t${n}`, text: String(n) }));
  const batches = sliceIntoBatches(entries, 2);
  assert.deepEqual(batches.map((b) => b.length), [2, 2, 1]);
  assert.deepEqual(batches.flat().map((e) => e.id), ['t1', 't2', 't3', 't4', 't5']);
});

test('sliceIntoBatches 空数组返回空数组', () => {
  assert.deepEqual(sliceIntoBatches([], 2), []);
});
