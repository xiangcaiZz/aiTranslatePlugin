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
