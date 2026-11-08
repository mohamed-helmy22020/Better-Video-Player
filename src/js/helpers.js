(() => {
  const VPE = globalThis.__VPE__;
  function debounce(fn, ms) {
    let t = 0;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
  }


  function waitForVideo(timeoutMs) {
    return new Promise((resolve) => {
      const found = document.querySelector("video");
      if (found) return resolve(found);

      let settled = false;
      const done = (v) => {
        if (settled) return;
        settled = true;
        obs.disconnect();
        clearTimeout(timer);
        resolve(v);
      };

      const obs = new MutationObserver(() => {
        const v = document.querySelector("video");
        if (v) done(v);
      });

      const timer = setTimeout(() => done(null), timeoutMs);

      const attach = () => {
        try {
          obs.observe(document.documentElement || document, {
            childList: true,
            subtree: true,
          });
        } catch {
          /* document not ready yet, retry on DOMContentLoaded */
        }
      };

      if (document.documentElement) attach();
      else
        document.addEventListener("readystatechange", attach, {
          once: true,
        });
    });
  }


  Object.assign(VPE, { debounce, waitForVideo });
})();
