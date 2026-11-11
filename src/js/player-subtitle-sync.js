(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el } = VPE;

  Object.assign(Player.prototype, {
    bindSubtitleSync() {
      const ui = this.ui;
      if (!ui || !ui.subPanel || ui.subSync) return;

      const wrap = el("div", "vpe-sub-sync");
      const label = el("span", "vpe-sub-sync-label", "Sync");
      const dec = el("button", "vpe-sub-sync-step", "&minus;");
      dec.type = "button";
      dec.title = "Subtitles earlier by 0.1s";
      const val = el("span", "vpe-sub-sync-val", "0.0s");
      const inc = el("button", "vpe-sub-sync-step", "+");
      inc.type = "button";
      inc.title = "Subtitles later by 0.1s";
      const reset = el("button", "vpe-sub-sync-reset", "Reset");
      reset.type = "button";
      reset.title = "Reset subtitle sync";

      wrap.append(label, dec, val, inc, reset);
      ui.subPanel.append(wrap);
      ui.subSync = { wrap, val };

      const adjust = (delta) => {
        const next = Math.round((this.subtitleDelay + delta) * 10) / 10;
        this.subtitleDelay = Math.min(10, Math.max(-10, next));
        this.paintSubtitleSync();
        this.pushSettings();
        this.subCueKey = null;
        this.updateSubtitleText();
      };

      dec.addEventListener("click", (e) => {
        e.stopPropagation();
        adjust(-0.1);
      });
      inc.addEventListener("click", (e) => {
        e.stopPropagation();
        adjust(0.1);
      });
      reset.addEventListener("click", (e) => {
        e.stopPropagation();
        this.subtitleDelay = 0;
        this.paintSubtitleSync();
        this.pushSettings();
        this.subCueKey = null;
        this.updateSubtitleText();
      });
      for (const evt of ["pointerdown", "pointerup", "click"]) {
        wrap.addEventListener(evt, (e) => e.stopPropagation());
      }

      this.paintSubtitleSync();
    },

    paintSubtitleSync() {
      const sync = this.ui && this.ui.subSync;
      if (!sync) return;
      const sign = this.subtitleDelay > 0 ? "+" : "";
      sync.val.textContent = sign + this.subtitleDelay.toFixed(1) + "s";
    },
  });
})();
