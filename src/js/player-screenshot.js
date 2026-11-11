(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el, svg, ICON } = VPE;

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

    takeScreenshot() {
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

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      try {
        ctx.drawImage(v, 0, 0, w, h);
      } catch (e) {
        this.showNote("Could not capture frame");
        return;
      }

      let url;
      try {
        url = canvas.toDataURL("image/png");
      } catch (e) {
        this.showNote("Screenshot not available for this video");
        return;
      }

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
      this.showNote("Screenshot saved");
    },
  });
})();
