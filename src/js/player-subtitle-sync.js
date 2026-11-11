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
      const val = el("input", "vpe-sub-sync-val");
      val.type = "number";
      val.step = "0.1";
      val.min = "-10";
      val.max = "10";
      val.value = "0";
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
        this.savePosition();
        this.subCueKey = null;
        this.updateSubtitleText();
        this.showNote(
          "Subtitle sync: " +
            (this.subtitleDelay > 0 ? "+" : "") +
            this.subtitleDelay.toFixed(1) +
            "s",
        );
      };

      const applyTyped = () => {
        const n = Number(val.value);
        if (!Number.isFinite(n)) {
          this.paintSubtitleSync();
          return;
        }
        this.subtitleDelay = Math.min(
          10,
          Math.max(-10, Math.round(n * 10) / 10),
        );
        this.paintSubtitleSync();
        this.pushSettings();
        this.savePosition();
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
        this.savePosition();
        this.subCueKey = null;
        this.updateSubtitleText();
      });
      val.addEventListener("change", (e) => {
        e.stopPropagation();
        applyTyped();
      });
      val.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          applyTyped();
          e.preventDefault();
        }
      });
      val.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          adjust(e.deltaY < 0 ? 0.1 : -0.1);
        },
        { passive: false },
      );
      for (const evt of ["pointerdown", "pointerup", "click"]) {
        wrap.addEventListener(evt, (e) => e.stopPropagation());
      }

      this.paintSubtitleSync();
    },

    adjustSubtitleSync(delta) {
      const next = Math.round((this.subtitleDelay + (delta || 0)) * 10) / 10;
      this.subtitleDelay = Math.min(10, Math.max(-10, next));
      this.paintSubtitleSync();
      const ctxSync = this.ui && this.ui.contextSubSync;
      if (ctxSync && ctxSync.val) ctxSync.val.value = this.subtitleDelay.toFixed(1);
      this.pushSettings();
      this.savePosition();
      this.subCueKey = null;
      this.updateSubtitleText();
      this.showNote(
        "Subtitle sync: " +
          (this.subtitleDelay > 0 ? "+" : "") +
          this.subtitleDelay.toFixed(1) +
          "s",
      );
    },

    paintSubtitleSync() {
      const sync = this.ui && this.ui.subSync;
      if (sync && sync.val) {
        sync.val.value = (Math.round(this.subtitleDelay * 10) / 10).toFixed(1);
      }
      const ctxSync = this.ui && this.ui.contextSubSync;
      if (ctxSync && ctxSync.val) {
        ctxSync.val.value = (Math.round(this.subtitleDelay * 10) / 10).toFixed(1);
      }
    },
  });
})();
