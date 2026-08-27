import { DEFAULT_SETTINGS, TARGET_LANGS } from './constants.js';

export function normalizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    baseUrl: typeof s.baseUrl === 'string' && s.baseUrl.trim() ? s.baseUrl.trim() : DEFAULT_SETTINGS.baseUrl,
    apiKey: typeof s.apiKey === 'string' ? s.apiKey : '',
    model: typeof s.model === 'string' ? s.model.trim() : '',
    targetLang: TARGET_LANGS.some((l) => l.value === s.targetLang) ? s.targetLang : DEFAULT_SETTINGS.targetLang,
    jsonMode: s.jsonMode !== false
  };
}

export function validateSettings(settings, { mode = 'save' } = {}) {
  const errors = {};
  if (!/^https?:\/\/.+/i.test(settings.baseUrl)) errors.baseUrl = 'API 地址需以 http(s):// 开头';
  if (!settings.model.trim()) errors.model = '请填写模型名称';
  if (mode === 'test' && !settings.apiKey.trim()) errors.apiKey = '请填写 API Key';
  return { ok: Object.keys(errors).length === 0, errors };
}
