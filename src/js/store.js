(() => {
  const VPE = globalThis.__VPE__;

  const store = {
    async get(keys) {
      try {
        return await chrome.storage.local.get(keys);
      } catch {
        return {};
      }
    },
    async set(obj) {
      try {
        await chrome.storage.local.set(obj);
      } catch {
        /* quota exceeded, or the context went away: the next write carries it */
      }
    },
    async remove(keys) {
      try {
        await chrome.storage.local.remove(keys);
      } catch {
        /* ignore */
      }
    },
  };

  function ask(type, extra) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          Object.assign({ type }, extra || {}),
          (resp) => {
            void chrome.runtime.lastError;
            resolve(resp || null);
          },
        );
      } catch {
        resolve(null);
      }
    });
  }

  Object.assign(VPE, { store, ask });
})();
