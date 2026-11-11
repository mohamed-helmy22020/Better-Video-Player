(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el, svg, ICON, ask } = VPE;

  Object.assign(Player.prototype, {
    bindScreenshot() {
      const ui = this.ui;
      if (!ui || !ui.row || ui.btnShot) return;

      const btn = el("button", "vpe-b vpe-btn-shot", svg(ICON.screenshot));
      btn.title = "Screenshot  (save current frame)";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.takeScreenshot();
      });

      if (ui.btnPip && ui.btnPip.parentNode === ui.row) {
        ui.row.insertBefore(btn, ui.btnPip);
      } else if (ui.btnFs && ui.btnFs.parentNode === ui.row) {
        ui.row.insertBefore(btn, ui.btnFs);
      } else {
        ui.row.append(btn);
      }
      ui.btnShot = btn;
    },

    async takeScreenshot() {
      const v = this.v;
      if (!v || v.readyState < 2) {
        this.showNote("No frame to capture");
        return;
      }
      const w = v.videoWidth || v.clientWidth || 0;
      const h = v.videoHeight || v.clientHeight || 0;
      if (!w || !h) {
        this.showNote("No frame to capture");
        return;
      }

      // Fast path: same-origin media can be drawn and exported directly.
      const directCanvas = document.createElement("canvas");
      directCanvas.width = w;
      directCanvas.height = h;
      const directCtx = directCanvas.getContext("2d");
      try {
        directCtx.drawImage(v, 0, 0, w, h);
        const url = directCanvas.toDataURL("image/png");
        this.downloadScreenshot(url, v);
        this.showNote("Screenshot saved");
        return;
      } catch (e) {
        // Cross-origin or otherwise tainted: fall back to capturing the
        // rendered tab, which is always origin-clean.
      }

      const rect = v.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;

      // Hide the player chrome so the captured tab does not include the
      // control bar, centre play button or subtitle overlay.
      const uiEl = this.ui && this.ui.ui ? this.ui.ui : null;
      const prevDisplay = uiEl ? uiEl.style.display : "";
      if (uiEl) uiEl.style.display = "none";
      // Let the browser repaint without the chrome before capturing.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      let resp;
      try {
        resp = await ask("vpe:captureVisibleTab", {});
      } finally {
        if (uiEl) uiEl.style.display = prevDisplay;
      }

      if (!resp || !resp.ok || !resp.dataUrl) {
        this.showNote(
          "Screenshot not available: " + (resp && resp.error ? resp.error : "no response"),
        );
        return;
      }
      const img = new Image();
      img.src = resp.dataUrl;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      }).catch(() => null);
      if (!img.naturalWidth) {
        this.showNote("Screenshot not available: image failed to load");
        return;
      }

      // The <video> uses object-fit: contain, so the displayed frame is
      // centred with letterbox bars. Crop to the frame, not the element.
      const vw = v.videoWidth || rect.width;
      const vh = v.videoHeight || rect.height;
      const elAspect = rect.width / rect.height;
      const vidAspect = vw / vh;
      let dispW = rect.width;
      let dispH = rect.height;
      if (vidAspect > elAspect) {
        dispH = rect.width / vidAspect;
      } else {
        dispW = rect.height * vidAspect;
      }
      const offX = (rect.width - dispW) / 2;
      const offY = (rect.height - dispH) / 2;

      const cropCanvas = document.createElement("canvas");
      const cw = Math.max(1, Math.round(dispW * dpr));
      const ch = Math.max(1, Math.round(dispH * dpr));
      cropCanvas.width = cw;
      cropCanvas.height = ch;
      const cropCtx = cropCanvas.getContext("2d");
      try {
        cropCtx.drawImage(
          img,
          Math.round((rect.left + offX) * dpr),
          Math.round((rect.top + offY) * dpr),
          cw,
          ch,
          0,
          0,
          cw,
          ch,
        );
        const url = cropCanvas.toDataURL("image/png");
        this.downloadScreenshot(url, v);
        this.showNote("Screenshot saved");
      } catch (e) {
        this.showNote("Screenshot not available: " + (e && e.message ? e.message : e));
      }
    },

    downloadScreenshot(url, v) {
      const base = String(this.fileName || "frame").replace(/\.[^.]+$/, "");
      const stamp = (Math.round((v.currentTime || 0) * 10) / 10)
        .toFixed(1)
        .replace(".", "_");
      const a = document.createElement("a");
      a.href = url;
      a.download = base + "-" + stamp + "s.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
    },
  });
})();
