import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText, createTranslationCache } from '../../src/shared/cache.js';

function fakeStorage() {
  const data = {};
  return {
    async get(key) {
      const result = {};
      if (typeof key === 'string') result[key] = data[key];
      else for (const k of Object.keys(key)) result[k] = data[k] ?? key[k];
      return result;
    },
    async set(obj) { Object.assign(data, obj); }
  };
}

function racyStorage() {
  const data = {};
  let arrived = 0;
  let open;
  const gate = new Promise((r) => (open = r));
  setTimeout(open, 500);
  return {
    async get(key) {
      arrived++;
      if (arrived === 3) open();
      await gate;
      const result = {};
      if (typeof key === 'string') result[key] = data[key];
      else for (const k of Object.keys(key)) result[k] = data[k] ?? key[k];
      return result;
    },
    async set(obj) { Object.assign(data, obj); }
  };
}

test('hashText 输出 64 位十六进制', async () => {
  const h = await hashText('你好');
  assert.match(h, /^[0-9a-f]{64}$/);
});

test('命中与未命中', async () => {
  const s = fakeStorage();
  const cache = createTranslationCache(s, 10);
  assert.equal(await cache.get('https://a.com/page', '你好'), null);
  await cache.set('https://a.com/page', '你好', 'hello');
  assert.equal(await cache.get('https://a.com/page', '你好'), 'hello');
});

test('超过配额淘汰最旧条目', async () => {
  const s = fakeStorage();
  const cache = createTranslationCache(s, 2);
  await cache.set('u', 't1', 'x1');
  await cache.set('u', 't2', 'x2');
  await cache.set('u', 't3', 'x3');
  assert.equal(await cache.get('u', 't1'), null);
  assert.equal(await cache.get('u', 't3'), 'x3');
});

test('并发 set 不丢失条目', async () => {
  const cache = createTranslationCache(racyStorage(), 100);
  await Promise.all([
    cache.set('u', 't1', 'x1'),
    cache.set('u', 't2', 'x2'),
    cache.set('u', 't3', 'x3')
  ]);
  assert.equal(await cache.get('u', 't1'), 'x1');
  assert.equal(await cache.get('u', 't2'), 'x2');
  assert.equal(await cache.get('u', 't3'), 'x3');
});

