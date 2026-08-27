import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

test('manifest.json 是合法 MV3 清单', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.permissions.includes('storage'));
  assert.ok(manifest.permissions.includes('scripting'));
  assert.equal(manifest.background.type, 'module');
  assert.ok(manifest.content_scripts.some((c) => c.matches.includes('<all_urls>')));
});

test('package.json 提供 npm test 脚本', async () => {
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.scripts.test, /node --test/);
});
