import { LIMITS } from './constants.js';
import { chunkItems } from './chunker.js';
import { parseTranslations } from './parser.js';
import * as apiModule from './api.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function markFailed(results, chunk, error) {
  for (const item of chunk) {
    const res = results.get(item.id);
    res.ok = false;
    res.error = error;
  }
}

export async function translateBatch({ items, pageUrl, targetLang, settings, cache, signal, onProgress, api = apiModule }) {
  const results = new Map(items.map((it) => [it.id, { id: it.id, translated: '', ok: false, error: null }]));
  const pending = [];

  for (const item of items) {
    if (cache) {
      const cached = await cache.get(pageUrl, item.text);
      if (cached !== null) {
        results.get(item.id).translated = cached;
        results.get(item.id).ok = true;
        continue;
      }
    }
    pending.push(item);
  }

  const chunks = chunkItems(pending, LIMITS.MAX_CHUNK_TOKENS);
  const queue = [...chunks];
  let done = 0;
  const total = chunks.length;

  async function processChunk(chunk) {
    const texts = chunk.map((it) => it.text);
    let attempt = 0;
    let useJsonMode = settings.jsonMode;
    while (true) {
      if (signal?.aborted) {
        markFailed(results, chunk, { kind: 'cancelled', message: '已取消' });
        return;
      }
      const r = await api.callChatCompletion({ baseUrl: settings.baseUrl, apiKey: settings.apiKey, model: settings.model, targetLang, texts, signal, jsonMode: useJsonMode });
      let err = r.error;
      if (r.ok) {
        const parsed = parseTranslations(r.content, texts.length);
        if (parsed.ok) {
          chunk.forEach((it, i) => {
            const res = results.get(it.id);
            res.translated = parsed.translations[i];
            res.ok = true;
            res.error = null;
          });
          if (cache) {
            await Promise.all(chunk.map((it, i) => cache.set(pageUrl, it.text, parsed.translations[i])));
          }
          return;
        }
        err = { kind: 'bad_response', message: '译文格式错误' };
      }
      if (err.kind === 'json_mode_rejected') {
        useJsonMode = false;
        attempt++;
        if (attempt > LIMITS.RETRY_MAX) { markFailed(results, chunk, err); return; }
        continue;
      }
      if (err.kind === 'auth' || err.kind === 'model_not_found') {
        markFailed(results, chunk, err);
        return;
      }
      if (attempt >= LIMITS.RETRY_MAX) {
        markFailed(results, chunk, err);
        return;
      }
      const delayMs = (err.retryAfter ?? 2 ** attempt) * 1000;
      attempt++;
      await sleep(delayMs);
      if (signal?.aborted) {
        markFailed(results, chunk, { kind: 'cancelled', message: '已取消' });
        return;
      }
    }
  }

  async function worker() {
    while (queue.length) {
      if (signal?.aborted) {
        while (queue.length) markFailed(results, queue.shift(), { kind: 'cancelled', message: '已取消' });
        return;
      }
      const chunk = queue.shift();
      await processChunk(chunk);
      done++;
      const chunkResults = chunk.map((it) => results.get(it.id));
      onProgress?.({ done, total, results: chunkResults });}
  }

  await Promise.all(Array.from({ length: Math.min(LIMITS.MAX_CONCURRENCY, chunks.length) }, worker));
  return [...results.values()];
}

export async function testConnection(settings, { api = apiModule } = {}) {
  const r = await api.callChatCompletion({ baseUrl: settings.baseUrl, apiKey: settings.apiKey, model: settings.model, targetLang: 'en', texts: ['你好'], jsonMode: settings.jsonMode });
  if (r.ok) {
    const p = parseTranslations(r.content, 1);
    return { ok: p.ok, message: p.ok ? '连接成功' : '连接成功，但返回格式异常' };
  }
  const messages = {
    auth: 'API Key 无效',
    model_not_found: '模型或接口路径不存在',
    rate_limit: '请求频率受限',
    network: '网络连接失败',
    timeout: '请求超时',
    bad_response: '响应异常',
    json_mode_rejected: '接口不支持 JSON 模式'
  };
  return { ok: false, message: messages[r.error.kind] || r.error.message };
}


