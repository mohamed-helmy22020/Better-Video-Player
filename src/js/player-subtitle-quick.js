(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el } = VPE;

  Object.assign(Player.prototype, {
    bindSubtitleQuick() {
      const ui = this.ui;
      if (!ui || !ui.subWrap || ui.subQuickBtn) return;

      const btn = el("button", "vpe-b vpe-btn-subquick", "Aa");
      btn.type = "button";
      btn.title = "Subtitle size and position (this video only)";

      const panel = el("div", "vpe-subquick-panel");
      panel.hidden = true;

      const title = el("div", "vpe-subquick-title", "Subtitle tweaks (this video)");

      const sizeRow = el("div", "vpe-subquick-row");
      const sizeLabel = el("span", "vpe-subquick-label", "Size");
      const sizeVal = el("span", "vpe-subquick-val", "auto");
      const sizeSlider = el("input", "vpe-subquick-slider");
      sizeSlider.type = "range";
      sizeSlider.min = "0";
      sizeSlider.max = "48";
      sizeSlider.step = "1";
      sizeSlider.value = "0";
      sizeRow.append(sizeLabel, sizeSlider, sizeVal);

      const posRow = el("div", "vpe-subquick-row");
      const posLabel = el("span", "vpe-subquick-label", "Position");
      const posVal = el("span", "vpe-subquick-val", "auto");
      const posSlider = el("input", "vpe-subquick-slider");
      posSlider.type = "range";
      posSlider.min = "0";
      posSlider.max = "240";
      posSlider.step = "1";
      posSlider.value = "0";
      posRow.append(posLabel, posSlider, posVal);

      const reset = el("button", "vpe-subquick-reset", "Reset to global");
      reset.type = "button";

      panel.append(title, sizeRow, posRow, reset);

      // Place the button next to the subtitle button.
      if (ui.btnSub && ui.btnSub.parentNode === ui.subWrap) {
        ui.subWrap.insertBefore(btn, ui.subPanel || null);
      } else {
        ui.subWrap.append(btn);
      }
      ui.subWrap.append(panel);

      ui.subQuickBtn = btn;
      ui.subQuickPanel = panel;

      const session = this.subSession || { fontSize: null, bottom: null };
      this.subSession = session;

      const updateLabels = () => {
        sizeVal.textContent =
          session.fontSize != null ? session.fontSize + "px" : "auto";
        posVal.textContent =
          session.bottom != null ? session.bottom + "px" : "auto";
      };

      const apply = () => {
        this.subSession = session;
        this.applySubtitleStyle();
      };

      sizeSlider.addEventListener("input", () => {
        const v = Number(sizeSlider.value);
        session.fontSize = v > 0 ? v : null;
        updateLabels();
        apply();
      });
      posSlider.addEventListener("input", () => {
        const v = Number(posSlider.value);
        session.bottom = v > 0 ? v : null;
        updateLabels();
        apply();
      });
      reset.addEventListener("click", (e) => {
        e.stopPropagation();
        session.fontSize = null;
        session.bottom = null;
        sizeSlider.value = "0";
        posSlider.value = "0";
        updateLabels();
        apply();
        this.showNote("Subtitle tweaks reset");
      });

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = panel.hidden;
        panel.hidden = !open;
        btn.classList.toggle("vpe-on", open);
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          this.closeSpeedPanel();
          this.closeAudioPanel();
          this.closeSubtitlePanel();
          // reflect current session
          sizeSlider.value = String(session.fontSize != null ? session.fontSize : 0);
          posSlider.value = String(session.bottom != null ? session.bottom : 0);
          updateLabels();
          this.paintChrome();
        }
        this.paintChrome();
        this.scheduleIdleHide();
      });

      for (const evt of ["pointerdown", "pointerup", "click"]) {
        panel.addEventListener(evt, (e) => e.stopPropagation());
      }

      updateLabels();
      this.paintSubtitleQuick();
    },

    paintSubtitleQuick() {
      const ui = this.ui;
      if (!ui || !ui.subQuickBtn) return;
      const open = ui.subQuickPanel && !ui.subQuickPanel.hidden;
      ui.subQuickBtn.classList.toggle("vpe-on", !!open);
    },
  });
})();
