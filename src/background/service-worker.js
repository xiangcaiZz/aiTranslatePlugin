import { DEFAULT_SETTINGS, STORAGE_KEYS, MESSAGE_TYPES, LIMITS } from '../shared/constants.js';
import { normalizeSettings, validateSettings } from '../shared/settings.js';
import { createTranslationCache } from '../shared/cache.js';
import { translateBatch, testConnection } from '../shared/translator.js';

const activeRequests = new Map();

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  if (!existing[STORAGE_KEYS.SETTINGS]) {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: DEFAULT_SETTINGS });
  }
});

async function getSettings() {
  const obj = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return normalizeSettings(obj[STORAGE_KEYS.SETTINGS]);
}

function sendToTab(tabId, message) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, (resp) => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(resp);
    });
  });
}

async function injectContentScript(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['src/content/content-script.js'] });
}

async function relayToActiveTab(message, actionType) {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || !tab.id) return { mode: 'idle' };
  let resp = await sendToTab(tab.id, { type: actionType });
  if (!resp) {
    try {
      await injectContentScript(tab.id);
      resp = await sendToTab(tab.id, { type: actionType });
    } catch {
      return { mode: 'idle' };
    }
  }
  return resp || { mode: 'idle' };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case MESSAGE_TYPES.GET_SETTINGS:
          sendResponse({ settings: await getSettings() });
          break;

        case MESSAGE_TYPES.TEST_CONNECTION: {
          const saved = await getSettings();
          const candidate = {
            ...saved,
            apiKey: typeof message.apiKey === 'string' && message.apiKey !== '' ? message.apiKey : saved.apiKey
          };
          const validation = validateSettings(candidate, { mode: 'test' });
          if (!validation.ok) {
            sendResponse({ ok: false, message: Object.values(validation.errors)[0] });
            break;
          }
          sendResponse(await testConnection(candidate));
          break;
        }

        case MESSAGE_TYPES.TRANSLATE_BATCH: {
          const settings = await getSettings();
          if (!settings.apiKey || !settings.model) {
            sendResponse({ ok: false, error: { kind: 'not_configured', message: '请先在设置页配置 API' } });
            break;
          }
          const controller = new AbortController();
          activeRequests.set(message.requestId, controller);
          try {
            const results = await translateBatch({
              items: message.items,
              pageUrl: message.pageUrl,
              targetLang: message.targetLang || settings.targetLang,
              settings,
              cache: createTranslationCache(chrome.storage.session, LIMITS.CACHE_QUOTA),
              signal: controller.signal,
              onProgress: ({ done, total, results: chunkResults }) => {
                if (sender.tab && sender.tab.id) {
                  sendToTab(sender.tab.id, {
                    type: MESSAGE_TYPES.TRANSLATE_BATCH_RESULT,
                    requestId: message.requestId,
                    batchIndex: message.batchIndex,
                    results: chunkResults
                  });
                }
              }
            });
            sendResponse({ ok: true, results });
          } finally {
            activeRequests.delete(message.requestId);
          }
          break;
        }

        case MESSAGE_TYPES.CANCEL_TRANSLATION:
          activeRequests.get(message.requestId)?.abort();
          activeRequests.delete(message.requestId);
          sendResponse({ ok: true });
          break;

        case MESSAGE_TYPES.POPUP_TRANSLATE_PAGE:
          sendResponse(await relayToActiveTab(message, MESSAGE_TYPES.CONTENT_TRANSLATE));
          break;

        case MESSAGE_TYPES.POPUP_RESTORE_PAGE:
          sendResponse(await relayToActiveTab(message, MESSAGE_TYPES.CONTENT_RESTORE));
          break;

        case MESSAGE_TYPES.POPUP_GET_STATUS:
          sendResponse(await relayToActiveTab(message, MESSAGE_TYPES.CONTENT_GET_STATUS));
          break;

        default:
          sendResponse({ ok: false, error: { kind: 'unknown_message', message: '未知消息类型' } });
      }
    } catch (e) {
      sendResponse({ ok: false, error: { kind: 'internal', message: e.message } });
    }
  })();
  return true;
});

