import { STORAGE_KEYS } from './constants.js';

export async function hashText(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function createTranslationCache(storageLike, quota) {
  const keyOf = (url, hash) => `${url}|${hash}`;
  let writeChain = Promise.resolve();

  async function read() {
    const obj = await storageLike.get({ [STORAGE_KEYS.CACHE]: {} });
    const raw = obj[STORAGE_KEYS.CACHE];
    const state = raw && Array.isArray(raw.order) ? raw : { cache: {}, order: [] };
    return state;
  }

  async function write(state) {
    await storageLike.set({ [STORAGE_KEYS.CACHE]: state });
  }

  return {
    async get(url, text) {
      const hash = await hashText(text);
      const state = await read();
      return state.cache[keyOf(url, hash)] ?? null;
    },
    set(url, text, translation) {
      // 串行化写操作：避免并发的读-改-写互相覆盖
      const run = async () => {
        const hash = await hashText(text);
        const state = await read();
        const key = keyOf(url, hash);
        state.cache[key] = translation;
        state.order = state.order.filter((k) => k !== key);
        state.order.push(key);
        while (state.order.length > quota) {
          const oldest = state.order.shift();
          delete state.cache[oldest];
        }
        await write(state);
      };
      const next = writeChain.then(run, run);
      writeChain = next.catch(() => {});
      return next;
    }
  };
}
