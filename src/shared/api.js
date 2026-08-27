import { LIMITS } from './constants.js';

export async function callChatCompletion({ baseUrl, apiKey, model, targetLang, texts, signal, timeoutMs = LIMITS.TIMEOUT_MS, jsonMode = true, fetchImpl = globalThis.fetch }) {
  const url = `${String(baseUrl).replace(/\/+$/, '')}/chat/completions`;
  const body = {
    model,
    temperature: 0.2,
    messages: [
      { role: 'system', content: `你是专业网页翻译引擎。把用户提供的文本翻译成${targetLang}。必须保留数字、单位、URL、邮箱、代码片段和变量名原样。不要改变顺序。` },
      { role: 'user', content: `返回一个 JSON 数组，长度与下列数组完全一致，元素为对应的译文，不要输出任何其他内容。\n${JSON.stringify(texts)}` }
    ]
  };
  if (jsonMode) body.response_format = { type: 'json_object' };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onOuterAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onOuterAbort);

  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
  } catch (e) {
    return { ok: false, content: null, error: { kind: ctrl.signal.aborted ? 'timeout' : 'network', message: e.message } };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
  }

  if (res.status === 401) return { ok: false, content: null, error: { kind: 'auth', message: 'API Key 无效' } };
  if (res.status === 404) return { ok: false, content: null, error: { kind: 'model_not_found', message: '模型不存在或接口路径错误' } };
  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after'));
    return { ok: false, content: null, error: { kind: 'rate_limit', message: '请求频率受限', retryAfter: Number.isFinite(retryAfter) ? retryAfter : null } };
  }
  if (res.status >= 500) return { ok: false, content: null, error: { kind: 'server', message: `服务端错误 ${res.status}` } };
  if (res.status === 400 && jsonMode) return { ok: false, content: null, error: { kind: 'json_mode_rejected', message: '该接口不支持 response_format' } };
  if (res.status < 200 || res.status >= 300) return { ok: false, content: null, error: { kind: 'http', message: `HTTP ${res.status}` } };

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, content: null, error: { kind: 'bad_response', message: '响应不是合法 JSON' } };
  }
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    return { ok: false, content: null, error: { kind: 'bad_response', message: '响应缺少译文内容' } };
  }
  return { ok: true, content, error: null };
}

