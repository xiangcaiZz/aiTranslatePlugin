import { DEFAULT_SETTINGS, STORAGE_KEYS, MESSAGE_TYPES, TARGET_LANGS, MODEL_PRESETS } from '../shared/constants.js';
import { normalizeSettings, validateSettings } from '../shared/settings.js';

const $ = (id) => document.getElementById(id);

function populateSelects() {
  const langSel = $('targetLang');
  langSel.replaceChildren(...TARGET_LANGS.map((l) => {
    const o = document.createElement('option');
    o.value = l.value;
    o.textContent = l.label;
    return o;
  }));
  $('modelPresets').replaceChildren(...MODEL_PRESETS.map((m) => {
    const o = document.createElement('option');
    o.value = m;
    return o;
  }));
}

async function load() {
  const obj = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  const s = normalizeSettings(obj[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS);
  $('baseUrl').value = s.baseUrl;
  $('apiKey').value = s.apiKey;
  $('model').value = s.model;
  $('targetLang').value = s.targetLang;
  $('jsonMode').checked = s.jsonMode;
}

function readForm() {
  return normalizeSettings({
    baseUrl: $('baseUrl').value,
    apiKey: $('apiKey').value,
    model: $('model').value,
    targetLang: $('targetLang').value,
    jsonMode: $('jsonMode').checked
  });
}

function setStatus(text, isError = false) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('error', isError);
}

async function save() {
  const s = readForm();
  const v = validateSettings(s, { mode: 'save' });
  if (!v.ok) { setStatus(Object.values(v.errors)[0], true); return; }
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: s });
  setStatus('已保存');
}

async function testConnection() {
  const s = readForm();
  const v = validateSettings(s, { mode: 'test' });
  if (!v.ok) { setStatus(Object.values(v.errors)[0], true); return; }
  setStatus('测试中…');
  const resp = await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.TEST_CONNECTION, apiKey: s.apiKey });
  setStatus(resp && resp.ok ? resp.message : (resp && resp.message ? resp.message : '连接失败'), !(resp && resp.ok));
}

populateSelects();
$('form').addEventListener('submit', (e) => { e.preventDefault(); save(); });
$('testBtn').addEventListener('click', testConnection);
load();
