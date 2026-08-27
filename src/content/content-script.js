(() => {
  'use strict';

  const BUTTON_ID = 'aitrans-float-btn';
  const SKIP_SELECTOR = 'script,style,code,pre,noscript,template,svg,iframe,object,embed,textarea,input,select,button,audio,video,canvas';
  let logic = null;
  let messageTypes = null;
  let host = null;
  let button = null;
  let labelEl = null;
  let observer = null;
  let debounceTimer = null;
  let initPromise = null;

  const STATE = {
    entries: new Map(),
    mode: 'idle',
    requestId: null,
    cancelled: false,
    nextId: 0
  };

  function ensureButton() {
    if (button) return;
    host = document.createElement('div');
    host.id = BUTTON_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      button {
        position: fixed; right: 24px; bottom: 24px; z-index: 2147483647;
        font: 14px/1.4 system-ui, sans-serif; padding: 10px 16px;
        border: none; border-radius: 20px; cursor: pointer;
        background: #1a73e8; color: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.25);
      }
      button[data-state="error"] { background: #d93025; }
    `;
    button = document.createElement('button');
    button.type = 'button';
    button.dataset.testid = 'aitrans-button';
    labelEl = document.createElement('span');
    button.appendChild(labelEl);
    shadow.append(style, button);
    document.documentElement.appendChild(host);
    button.addEventListener('click', onButtonClick);
  }

  function setLabel(text, isError = false) {
    if (!labelEl) return;
    labelEl.textContent = text;
    button.dataset.state = isError ? 'error' : 'normal';
  }

  async function ensureModules() {
    if (logic && messageTypes) return;
    const [logicMod, constMod] = await Promise.all([
      import(chrome.runtime.getURL('src/content/logic.js')),
      import(chrome.runtime.getURL('src/shared/constants.js'))
    ]);
    logic = logicMod;
    messageTypes = constMod.MESSAGE_TYPES;
  }

  function sendMessage(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (resp) => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(resp);
      });
    });
  }

  async function getSettings() {
    const resp = await sendMessage({ type: messageTypes.GET_SETTINGS });
    return resp && resp.settings ? resp.settings : null;
  }

  function isVisible(el) {
    if (!el.getClientRects().length) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function addTextEntryIfNew(node, seenTexts) {
    const text = node.nodeValue;
    if (logic.isSkippableText(text)) return false;
    const parent = node.parentElement;
    if (!parent || logic.isSkippableTag(parent.tagName)) return false;
    if (parent.closest(SKIP_SELECTOR)) return false;
    if (parent.closest('[translate="no"]')) return false;
    if (!isVisible(parent)) return false;
    for (const entry of STATE.entries.values()) {
      if (entry.type === 'text' && entry.text === text) {
        entry.extraNodes.push(node);
        seenTexts.add(text);
        return false;
      }
    }
    if (seenTexts.has(text)) return false;
    seenTexts.add(text);
    const id = `t${STATE.nextId++}`;
    STATE.entries.set(id, { id, type: 'text', node, original: text, text, translated: null, status: 'pending', extraNodes: [] });
    return true;
  }

  function addAltEntryIfNew(img, seenTexts) {
    const alt = img.getAttribute('alt');
    if (!alt || alt.trim().length < 2) return false;
    for (const entry of STATE.entries.values()) {
      if (entry.type === 'alt' && entry.text === alt) {
        entry.extraNodes.push(img);
        seenTexts.add(alt);
        return false;
      }
    }
    if (seenTexts.has(alt)) return false;
    seenTexts.add(alt);
    const id = `t${STATE.nextId++}`;
    STATE.entries.set(id, { id, type: 'alt', node: img, original: alt, text: alt, translated: null, status: 'pending', extraNodes: [] });
    return true;
  }

  function collectEntries(root) {
    const seenTexts = new Set();
    for (const entry of STATE.entries.values()) seenTexts.add(entry.text);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) addTextEntryIfNew(walker.currentNode, seenTexts);
    root.querySelectorAll('img[alt]').forEach((img) => addAltEntryIfNew(img, seenTexts));
  }

  function locateRoot() {
    const direct = document.querySelector('article, main, [role="main"]');
    if (direct) return direct;
    const candidates = [];
    document.querySelectorAll('body div, body section, body td').forEach((el) => {
      const paras = el.children ? [...el.children].filter((c) => c.tagName === 'P').length : 0;
      let textLen = 0;
      let linkTextLen = 0;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const t = walker.currentNode.nodeValue;
        textLen += t.length;
        if (walker.currentNode.parentElement && walker.currentNode.parentElement.closest('a')) linkTextLen += t.length;
      }
      candidates.push({ el, textLen, linkTextLen, pCount: paras });
    });
    const idx = logic.rankCandidates(candidates.map(({ textLen, linkTextLen, pCount }) => ({ textLen, linkTextLen, pCount })));
    return idx === -1 ? document.body : candidates[idx].el;
  }

  function writeEntry(entry, value) {
    if (entry.type === 'text') {
      entry.node.nodeValue = value;
      for (const extra of entry.extraNodes) extra.nodeValue = value;
    } else {
      entry.node.setAttribute('alt', value);
      for (const extra of entry.extraNodes) extra.setAttribute('alt', value);
    }
  }

  function applyResults(results) {
    for (const r of results) {
      const entry = STATE.entries.get(r.id);
      if (!entry) continue;
      if (r.ok) {
        entry.translated = r.translated;
        entry.status = 'done';
        writeEntry(entry, r.translated);
      } else {
        entry.status = 'failed';
        entry.error = r.error;
      }
    }
  }

  function hasFailed() {
    for (const entry of STATE.entries.values()) {
      if (entry.status === 'failed') return true;
    }
    return false;
  }

  async function translate() {
    if (STATE.mode === 'translating') return;
    const settings = await getSettings();
    if (!settings || !settings.apiKey || !settings.model) {
      setLabel('请先配置 API', true);
      return;
    }
    const root = locateRoot();
    collectEntries(root);
    const todo = [...STATE.entries.values()].filter((e) => e.status === 'pending' || e.status === 'failed');
    if (!todo.length) { toggleView(false); return; }
    STATE.cancelled = false;
    STATE.requestId = `r${Date.now()}`;
    const batches = logic.sliceIntoBatches(todo, 60);
    STATE.mode = 'translating';
    setLabel(`翻译中 0/${batches.length}`);
    for (let i = 0; i < batches.length; i++) {
      if (STATE.cancelled) break;
      const items = batches[i].map((e) => ({ id: e.id, text: e.text }));
      const resp = await sendMessage({
        type: messageTypes.TRANSLATE_BATCH,
        requestId: STATE.requestId,
        batchIndex: i,
        totalBatches: batches.length,
        pageUrl: location.href,
        targetLang: settings.targetLang,
        items
      });
      if (resp && resp.results) applyResults(resp.results);
      setLabel(`翻译中 ${Math.min(i + 1, batches.length)}/${batches.length}`);
    }
    if (STATE.cancelled) { STATE.mode = 'partial'; setLabel('已取消', true); return; }
    const failed = hasFailed();
    STATE.mode = failed ? 'partial' : 'done';
    setLabel(failed ? '重试失败段落' : '还原原文');
  }

  function toggleView(restore) {
    for (const entry of STATE.entries.values()) {
      if (entry.status !== 'done') continue;
      writeEntry(entry, restore ? entry.original : entry.translated);
    }
    STATE.mode = restore ? 'original' : 'done';
    setLabel(restore ? '翻译此页' : '还原原文');
  }

  async function onButtonClick() {
    if (!logic || !messageTypes) return;
    if (STATE.mode === 'translating') {
      STATE.cancelled = true;
      await sendMessage({ type: messageTypes.CANCEL_TRANSLATION, requestId: STATE.requestId });
      return;
    }
    if (STATE.mode === 'done') { toggleView(true); return; }
    await translate();
  }

  function scanSubtree(root, seenTexts) {
    let hasNew = false;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (addTextEntryIfNew(walker.currentNode, seenTexts)) hasNew = true;
    }
    root.querySelectorAll('img[alt]').forEach((img) => {
      if (addAltEntryIfNew(img, seenTexts)) hasNew = true;
    });
    return hasNew;
  }

  function setupObserver() {
    observer = new MutationObserver((mutations) => {
      if (STATE.mode !== 'done' && STATE.mode !== 'partial' && STATE.mode !== 'original') return;
      const seenTexts = new Set();
      for (const entry of STATE.entries.values()) seenTexts.add(entry.text);
      let hasNew = false;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType === Node.ELEMENT_NODE) {
            if (scanSubtree(n, seenTexts)) hasNew = true;
          } else if (n.nodeType === Node.TEXT_NODE) {
            if (addTextEntryIfNew(n, seenTexts)) hasNew = true;
          }
        }
      }
      if (hasNew && (STATE.mode === 'done' || STATE.mode === 'partial')) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => translate(), 500);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function handleMessage(msg, sender, sendResponse) {
    if (!messageTypes) { sendResponse({ ok: false }); return; }
    if (msg.type === messageTypes.TRANSLATE_BATCH_RESULT) {
      if (msg.results) applyResults(msg.results);
      sendResponse({ ok: true });
    } else if (msg.type === messageTypes.CONTENT_TRANSLATE) {
      sendResponse({ type: messageTypes.CONTENT_STATUS_RESULT, mode: STATE.mode });
      translate();
    } else if (msg.type === messageTypes.CONTENT_RESTORE) {
      sendResponse({ type: messageTypes.CONTENT_STATUS_RESULT, mode: STATE.mode });
      toggleView(true);
    } else if (msg.type === messageTypes.CONTENT_GET_STATUS) {
      sendResponse({ type: messageTypes.CONTENT_STATUS_RESULT, mode: STATE.mode });
    } else {
      sendResponse({ ok: false });
    }
  }

  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      await ensureModules();
      ensureButton();
      setupObserver();
      setLabel('翻译此页');
    })();
    return initPromise;
  }

  chrome.runtime.onMessage.addListener(handleMessage);
  init().catch((e) => console.error('aitrans init error', e));
})();

