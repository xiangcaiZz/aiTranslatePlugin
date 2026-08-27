> 状态：2026-08-27 用户要求直接开发，本计划仅作参考，实际实现以代码与设计文档为准。

# AI 网页翻译浏览器插件 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个 Chrome/Edge（Manifest V3）浏览器插件：用户配置 OpenAI 兼容 API 后，手动触发翻译网页正文，原地替换文本节点，可切换原文/译文，刷新后从缓存恢复。

**Architecture:** 无打包器的原生 JS 扩展。后台 service worker（ES module）作为唯一调 AI 接口的组件，负责分块、缓存、限流重试；content script（classic script，动态 import 纯逻辑模块）负责正文提取与文本节点写回；设置页与弹窗只做 UI 与消息。单元测试用 Node 内置 `node --test`（零依赖），E2E 用 Playwright + 本地 mock OpenAI 兼容服务。

**Tech Stack:** Manifest V3；原生 JavaScript（ES modules，无打包器）；Node ≥ 18（仅测试）；Playwright（开发依赖，仅 E2E）；本地 node:http mock 服务。

## Global Constraints

- 平台：Chrome / Edge，Manifest V3，无打包器、无运行时依赖。
- API 兼容 OpenAI `/chat/completions`；请求体含 `model`、`messages`；译文以 JSON 数组返回，长度与输入一致。
- 目标语言默认 `zh-CN`，源语言由模型自动识别。
- 过滤规则：跳过 `script`、`style`、`code`、`pre`、`noscript`、`template`、`svg`、`iframe`、`object`、`embed`、`textarea`、`input`、`select`、`button`、`audio`、`video`、`canvas`、隐藏元素、`translate="no"`；跳过修剪后长度 < 2 的文本；代码块不翻；`img[alt]` 参与翻译。
- 分块：单请求估算 token 上限 2000（`MAX_CHUNK_TOKENS`）；内容脚本粗分批 60 段（`BATCH_SIZE`）；并发上限 3（`MAX_CONCURRENCY`）；请求超时 60s（`TIMEOUT_MS`）；重试最多 3 次（`RETRY_MAX`）。
- 缓存：`chrome.storage.session`，key 为 `页面URL|文本SHA-256`，配额 2000 条，超配额淘汰最旧。
- API Key 仅存 `chrome.storage.local`，仅后台 service worker 读取。
- 消息类型一律使用 `src/shared/constants.js` 导出的 `MESSAGE_TYPES`，禁止硬编码字符串。
- 每个任务必须结束于一次 git commit；提交信息使用 conventional commit 前缀。
- 测试命令：`npm test`（单测）；`npx playwright test`（E2E，需 mock 服务运行）。
- 目录约定：源码 `src/`，单测 `tests/unit/`，E2E `tests/e2e/`，文档 `docs/`。

---

## File Structure

```
AiTranslatePlugin/
├── manifest.json                    # MV3 清单：权限、入口、内容脚本声明
├── package.json                     # type:module、test 脚本、playwright devDependency
├── playwright.config.mjs            # E2E 配置：加载扩展、启动 mock 服务
├── .gitignore                       # node_modules、test-results
├── README.md                        # 安装/配置/手动测试说明
├── src/
│   ├── options/
│   │   ├── options.html             # 设置页骨架
│   │   ├── options.js               # 表单加载/保存/测试连接（module script）
│   │   └── options.css
│   ├── popup/
│   │   ├── popup.html               # 弹窗骨架
│   │   ├── popup.js                 # 状态展示与翻译/还原按钮（module script）
│   │   └── popup.css
│   ├── background/
│   │   └── service-worker.js        # 消息路由、激活翻译请求、注入兜底
│   ├── content/
│   │   ├── content-script.js        # classic script：按钮、提取、写回、切换、防重绘
│   │   └── logic.js                 # ES module（web_accessible）：过滤/评分/分批纯函数
│   └── shared/
│       ├── constants.js             # 默认设置、语言、模型预设、限额、消息类型
│       ├── chunker.js               # estimateTokens / chunkItems
│       ├── parser.js                # parseTranslations
│       ├── cache.js                 # hashText / createTranslationCache
│       ├── api.js                   # callChatCompletion / 错误归一化
│       ├── translator.js            # translateBatch / testConnection / 并发与重试
│       └── settings.js              # normalizeSettings / validateSettings
├── tests/
│   ├── unit/                        # node --test 单测（零依赖）
│   └── e2e/
│       ├── helpers/
│       │   ├── mock-server.mjs      # OpenAI 兼容 mock + fixture 页面 + 场景开关
│       │   └── extension.mjs        # 取扩展 ID / 打开扩展页的辅助函数
│       ├── smoke.spec.mjs           # 加载扩展冒烟
│       ├── options.spec.mjs         # 设置保存/加载/测试连接
│       ├── popup.spec.mjs           # 弹窗状态与按钮
│       └── translate.spec.mjs       # 全流程：翻译/还原/缓存/429/坏JSON/无效Key
└── docs/
```

## Task 1: 项目脚手架

**Files:**
- Create: `package.json`
- Create: `manifest.json`
- Create: `.gitignore`
- Create: `README.md`
- Create: `src/options/options.html`、`src/popup/popup.html`（占位）
- Create: `tests/unit/scaffold.test.js`

**Interfaces:**
- Consumes: 无。
- Produces: 后续所有任务依赖的目录结构、`npm test` 命令、manifest 骨架（含 `web_accessible_resources` 声明 `src/content/logic.js`）。

- [ ] **Step 1: 创建目录与占位文件**

创建目录：`src/options`、`src/popup`、`src/background`、`src/content`、`src/shared`、`tests/unit`、`tests/e2e/helpers`。

`src/options/options.html`（占位，后续任务 10 替换）：

```html
<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>设置</title></head><body></body></html>
```

`src/popup/popup.html`（占位，后续任务 11 替换）：

```html
<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>翻译</title></head><body></body></html>
```

- [ ] **Step 2: 写脚手架测试**

`tests/unit/scaffold.test.js`：

```js
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

test('manifest.json 是合法 MV3 清单', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.permissions.includes('storage'));
  assert.ok(manifest.permissions.includes('scripting'));
  assert.ok(manifest.background.service_worker.endsWith('.js'));
  assert.equal(manifest.background.type, 'module');
  assert.ok(manifest.content_scripts.some((c) => c.matches.includes('<all_urls>')));
});

test('package.json 提供 npm test 脚本', async () => {
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.scripts.test, /node --test/);
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npm test`
Expected: FAIL —— manifest.json / package.json 不存在。

- [ ] **Step 4: 创建 package.json、manifest.json、.gitignore、README.md**

`package.json`：

```json
{
  "name": "ai-web-translator",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test tests/unit/"
  }
}
```

`manifest.json`：

```json
{
  "manifest_version": 3,
  "name": "AI 网页翻译",
  "version": "0.1.0",
  "description": "手动触发，AI 翻译网页正文，可一键切换原文/译文",
  "permissions": ["storage", "scripting", "activeTab"],
  "host_permissions": ["<all_urls>"],
  "background": {
    "service_worker": "src/background/service-worker.js",
    "type": "module"
  },
  "action": {
    "default_popup": "src/popup/popup.html",
    "default_title": "AI 网页翻译"
  },
  "options_page": "src/options/options.html",
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["src/content/content-script.js"],
      "run_at": "document_idle"
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["src/content/logic.js"],
      "matches": ["<all_urls>"]
    }
  ]
}
```

`.gitignore`：

```gitignore
node_modules/
test-results/
playwright-report/
```

`README.md`（骨架，任务 15 补全）：

```markdown
# AI 网页翻译

Chrome/Edge 浏览器插件：手动触发，AI 翻译网页正文，可切换原文/译文。

开发：`npm test` 跑单元测试；`npx playwright test` 跑端到端测试。
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npm test`
Expected: PASS（2 个测试）。

- [ ] **Step 6: 提交**

```bash
git add package.json manifest.json .gitignore README.md src/options/options.html src/popup/popup.html tests/unit/scaffold.test.js
git commit -m "chore: 项目脚手架（MV3 清单与测试入口）"
```

## Task 2: E2E 基础设施

**Files:**
- Create: `playwright.config.mjs`
- Create: `tests/e2e/helpers/mock-server.mjs`
- Create: `tests/e2e/helpers/extension.mjs`
- Create: `tests/e2e/smoke.spec.mjs`
- Modify: `package.json`（加 devDependency 与 E2E 脚本）

**Interfaces:**
- Consumes: Task 1 的 manifest 与目录。
- Produces: `extensionId(context)` 辅助函数；mock 服务端点 `/v1/chat/completions`（POST）与 `/article`（GET）；后续所有 E2E 测试的基础设施。

- [ ] **Step 1: 安装 Playwright 并写失败测试**

Run: `npm install -D @playwright/test`（需要网络；若沙箱拒绝，使用非沙箱安装）。

`tests/e2e/smoke.spec.mjs`：

```js
import { test, expect } from '@playwright/test';
import { extensionId } from './helpers/extension.mjs';

test('扩展加载且后台 service worker 存在', async ({ context }) => {
  const id = await extensionId(context);
  expect(id).toMatch(/^[a-p]{32}$/);
});
```

`tests/e2e/helpers/extension.mjs`：

```js
export async function extensionId(context) {
  const workers = context.serviceWorkers();
  if (!workers.length) throw new Error('未找到扩展 service worker');
  return new URL(workers[0].url()).host;
}

export async function extensionUrl(context, path) {
  return `chrome-extension://${await extensionId(context)}/${path}`;
}
```

- [ ] **Step 2: 运行确认失败**

Run: `npx playwright test tests/e2e/smoke.spec.mjs`
Expected: FAIL —— 未配置浏览器加载扩展。

- [ ] **Step 3: 写 mock 服务与 Playwright 配置**

`tests/e2e/helpers/mock-server.mjs`：

```js
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 8787);
export let requestCount = 0;

const FIXTURE = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>文章</title></head>
<body>
  <nav>导航</nav>
  <article id="main">
    <h1>标题</h1>
    <p>第一段 TRIGGER_429。</p>
    <p>第二段正常文本。</p>
    <p>第三段 TRIGGER_BAD_JSON。</p>
    <p>第二段正常文本。</p>
    <pre><code>const x = 1;</code></pre>
    <img alt="图片说明" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
    <p style="display:none">隐藏文本</p>
    <p translate="no">不翻译的段落</p>
  </article>
</body></html>`;

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/article') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(FIXTURE);
    return;
  }
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    requestCount++;
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const parsed = JSON.parse(body);
      const jsonMatch = parsed.messages[1].content.match(/\[[\s\S]*\]/);
      const texts = JSON.parse(jsonMatch[0]);
      const auth = req.headers.authorization;
      if (auth !== 'Bearer sk-test-valid') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'invalid key' } }));
        return;
      }
      if (texts.some((t) => t.includes('TRIGGER_429')) && requestCount <= 2) {
        res.writeHead(429, { 'Retry-After': '1', 'Content-Type': 'application/json' });
        res.end('{}');
        return;
      }
      if (texts.some((t) => t.includes('TRIGGER_BAD_JSON'))) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: '这不是 JSON' } }] }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(texts.map((t) => `【译】${t}`)) } }]
      }));
    });
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(PORT, '127.0.0.1', () => console.log(`mock server on ${PORT}`));
```

`playwright.config.mjs`：

```js
import { defineConfig } from '@playwright/test';
import path from 'node:path';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60000,
  use: {
    launchOptions: {
      args: [
        `--disable-extensions-except=${path.resolve('.')}`,
        `--load-extension=${path.resolve('.')}`
      ]
    }
  },
  webServer: {
    command: 'node tests/e2e/helpers/mock-server.mjs',
    port: 8787,
    reuseExistingServer: true
  }
});
```

Run: `npx playwright install chromium`（下载浏览器，需要网络）。

- [ ] **Step 4: 运行确认通过**

Run: `npx playwright test tests/e2e/smoke.spec.mjs`
Expected: PASS —— 能取到 32 位扩展 ID（即扩展成功加载、service worker 运行）。

- [ ] **Step 5: 提交**

```bash
git add package.json package-lock.json playwright.config.mjs tests/e2e
git commit -m "test: E2E 基础设施（Playwright 与 mock 模型服务）"
```
## Task 3: 常量与分块器

**Files:**
- Create: `src/shared/constants.js`
- Create: `src/shared/chunker.js`
- Test: `tests/unit/chunker.test.js`

**Interfaces:**
- Consumes: 无。
- Produces: `DEFAULT_SETTINGS`、`TARGET_LANGS`、`MODEL_PRESETS`、`STORAGE_KEYS`、`LIMITS`、`MESSAGE_TYPES`（后续所有任务使用）；`estimateTokens(text) → number`；`chunkItems(items, maxTokens) → items[][]`（items 形如 `{id, text}`，保持顺序）。

- [ ] **Step 1: 写失败测试**

`tests/unit/chunker.test.js`：

```js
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
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test`
Expected: FAIL —— 找不到 `../../src/shared/chunker.js`。

- [ ] **Step 3: 实现**

`src/shared/constants.js`：

```js
export const DEFAULT_SETTINGS = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: '',
  targetLang: 'zh-CN',
  jsonMode: true
};

export const TARGET_LANGS = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'fr', label: 'Français' },
  { value: 'de', label: 'Deutsch' },
  { value: 'es', label: 'Español' },
  { value: 'ru', label: 'Русский' }
];

export const MODEL_PRESETS = [
  'gpt-4o-mini', 'gpt-4o', 'deepseek-chat', 'deepseek-reasoner',
  'qwen-plus', 'qwen-turbo', 'moonshot-v1-8k', 'glm-4-flash'
];

export const STORAGE_KEYS = {
  SETTINGS: 'settings',
  CACHE: 'translationCache'
};

export const LIMITS = {
  BATCH_SIZE: 60,
  MAX_CHUNK_TOKENS: 2000,
  MAX_CONCURRENCY: 3,
  TIMEOUT_MS: 60000,
  RETRY_MAX: 3,
  CACHE_QUOTA: 2000
};

export const MESSAGE_TYPES = {
  TRANSLATE_BATCH: 'TRANSLATE_BATCH',
  TRANSLATE_BATCH_RESULT: 'TRANSLATE_BATCH_RESULT',
  PROGRESS: 'PROGRESS',
  CANCEL_TRANSLATION: 'CANCEL_TRANSLATION',
  GET_SETTINGS: 'GET_SETTINGS',
  TEST_CONNECTION: 'TEST_CONNECTION',
  POPUP_TRANSLATE_PAGE: 'POPUP_TRANSLATE_PAGE',
  POPUP_RESTORE_PAGE: 'POPUP_RESTORE_PAGE',
  POPUP_GET_STATUS: 'POPUP_GET_STATUS',
  CONTENT_TRANSLATE: 'CONTENT_TRANSLATE',
  CONTENT_RESTORE: 'CONTENT_RESTORE',
  CONTENT_GET_STATUS: 'CONTENT_GET_STATUS',
  CONTENT_STATUS_RESULT: 'CONTENT_STATUS_RESULT'
};
```

`src/shared/chunker.js`：

```js
export function estimateTokens(text) {
  const cjk = (text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const other = text.length - cjk;
  return Math.ceil(cjk + other * 0.3);
}

export function chunkItems(items, maxTokens) {
  const chunks = [];
  let current = [];
  let currentTokens = 0;
  for (const item of items) {
    const tokens = estimateTokens(item.text);
    if (current.length > 0 && currentTokens + tokens > maxTokens) {
      chunks.push(current);
      current = [];
      currentTokens = 0;
    }
    current.push(item);
    currentTokens += tokens;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/shared/constants.js src/shared/chunker.js tests/unit/chunker.test.js
git commit -m "feat: 常量定义与分块器"
```

## Task 4: 译文解析器

**Files:**
- Create: `src/shared/parser.js`
- Test: `tests/unit/parser.test.js`

**Interfaces:**
- Consumes: 无。
- Produces: `parseTranslations(raw, expectedCount) → {ok, translations}`。

- [ ] **Step 1: 写失败测试**

`tests/unit/parser.test.js`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTranslations } from '../../src/shared/parser.js';

test('解析干净 JSON 数组', () => {
  const r = parseTranslations('["你好","世界"]', 2);
  assert.equal(r.ok, true);
  assert.deepEqual(r.translations, ['你好', '世界']);
});

test('解析被 ```json 围栏包裹的输出', () => {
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
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test`
Expected: FAIL —— 找不到 parser.js。

- [ ] **Step 3: 实现**

`src/shared/parser.js`：

```js
export function parseTranslations(raw, expectedCount) {
  if (typeof raw !== 'string') return { ok: false, translations: [] };
  let s = raw.trim();
  const fence = s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  if (fence) s = fence[1].trim();
  const first = s.indexOf('[');
  const last = s.lastIndexOf(']');
  if (first === -1 || last <= first) return { ok: false, translations: [] };
  try {
    const arr = JSON.parse(s.slice(first, last + 1));
    if (!Array.isArray(arr) || arr.length !== expectedCount) {
      return { ok: false, translations: [] };
    }
    if (arr.some((x) => typeof x !== 'string')) return { ok: false, translations: [] };
    return { ok: true, translations: arr };
  } catch {
    return { ok: false, translations: [] };
  }
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/shared/parser.js tests/unit/parser.test.js
git commit -m "feat: 译文 JSON 解析器"
```

