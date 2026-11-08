(() => {
  'use strict';

  const ID = globalThis.__VPE_ID__;
  if (!ID) return;
  if (window.top !== window) return; // top frame only
  if (window.__vpeBooted) return;
  window.__vpeBooted = true;

  const VPE = globalThis.__VPE__;
  const store = VPE.store;
  const ask = VPE.ask;
  const clamp = VPE.clamp;
  const waitForVideo = VPE.waitForVideo;
  const buildUI = VPE.buildUI;
  const Player = VPE.Player;

  const PAGE_URL = location.href;
  if (!ID.isDirectVideo(PAGE_URL)) return; // manifest globs are a fast pre-filter only

  (async function boot() {
    const settings = (await store.get("vpe:settings"))["vpe:settings"] || {};
    if (settings.enabled === false) return;

    const video = await waitForVideo(30000);
    if (!video) return;

    const fileName = ID.fileNameOf(PAGE_URL);
    let size = null;
    const probe = await ask("vpe:probe", { url: PAGE_URL });
    if (probe && probe.ok)
      size = Number.isFinite(probe.size) ? probe.size : null;
    const key = ID.makeKey(fileName, size);

    const saved = (await store.get(key))[key] || null;

    const ui = buildUI(video);
    const saveIntervalMs =
      clamp(Number(settings.saveEverySec) || 15, 5, 300) * 1000;
    const controller = new Player(video, ui, {
      key,
      fileName,
      size,
      saved,
      settings,
      saveIntervalMs,
    });

    controller.start();
  })();
})();
