import { MESSAGE_TYPES } from '../shared/constants.js';

const $ = (id) => document.getElementById(id);

function send(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (resp) => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(resp);
    });
  });
}

function statusText(mode) {
  return {
    idle: '未翻译',
    translating: '翻译中…',
    done: '已翻译（可还原）',
    partial: '部分失败（可重试）',
    original: '原文模式',
    failed: '翻译失败'
  }[mode] || mode;
}

async function refresh() {
  const settingsResp = await send({ type: MESSAGE_TYPES.GET_SETTINGS });
  const configured = !!(settingsResp && settingsResp.settings && settingsResp.settings.apiKey && settingsResp.settings.model);
  const statusResp = await send({ type: MESSAGE_TYPES.POPUP_GET_STATUS });
  const mode = statusResp && statusResp.mode ? statusResp.mode : 'idle';
  $('status').textContent = configured ? statusText(mode) : '请先在设置页配置 API';
  $('translateBtn').disabled = !configured || mode === 'translating';
  $('restoreBtn').disabled = !configured || !['done', 'partial'].includes(mode);
  $('translateBtn').textContent = mode === 'done' ? '切换原文' : '翻译此页';
}

$('translateBtn').addEventListener('click', async () => {
  await send({ type: MESSAGE_TYPES.POPUP_TRANSLATE_PAGE });
  refresh();
});

$('restoreBtn').addEventListener('click', async () => {
  await send({ type: MESSAGE_TYPES.POPUP_RESTORE_PAGE });
  refresh();
});

$('openOptions').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

refresh();
