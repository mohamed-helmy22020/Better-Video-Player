(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el, svg, ICON } = VPE;

  Object.assign(Player.prototype, {
    bindGearSettings() {
      const ui = this.ui;
      if (!ui || !ui.row || ui.btnGear) return;

      const wrap = el("div", "vpe-gear-wrap");
      const btn = el("button", "vpe-b vpe-btn-gear", svg(ICON.gear));
      btn.type = "button";
      btn.title = "Settings";

      const panel = el("div", "vpe-gear-panel");
      panel.hidden = true;

      const title = el("div", "vpe-gear-title", "Settings");

      // Speed control is moved here to declutter the main bar.
      const speedRow = el("div", "vpe-gear-row");
      const speedLabel = el("span", "vpe-gear-label", "Speed");
      const speedBox = el("div", "vpe-gear-speed");
      if (ui.speedWrap && ui.speedWrap.parentNode) {
        ui.speedWrap.parentNode.removeChild(ui.speedWrap);
      }
      if (ui.speedWrap) speedBox.append(ui.speedWrap);
      speedRow.append(speedLabel, speedBox);

      const saveBox = el("div", "vpe-gear-row");
      const saveLabel = el("span", "vpe-gear-label", "Save position");
      const saveBtn = ui.btnSave;
      if (saveBtn && saveBtn.parentNode) {
        saveBtn.parentNode.removeChild(saveBtn);
      }
      saveBox.append(saveLabel, saveBtn);

      const pinBox = el("div", "vpe-gear-row");
      const pinLabel = el("span", "vpe-gear-label", "Pin controls");
      const pinBtn = ui.btnPin;
      if (pinBtn && pinBtn.parentNode) {
        pinBtn.parentNode.removeChild(pinBtn);
      }
      pinBox.append(pinLabel, pinBtn);

      panel.append(title, speedRow, saveBox, pinBox);
      wrap.append(btn, panel);

      if (ui.btnFs && ui.btnFs.parentNode === ui.row) {
        ui.row.insertBefore(wrap, ui.btnFs);
      } else {
        ui.row.append(wrap);
      }

      ui.btnGear = btn;
      ui.gearWrap = wrap;
      ui.gearPanel = panel;

      const openPanel = () => {
        const open = panel.hidden;
        panel.hidden = !open;
        btn.classList.toggle("vpe-on", open);
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          this.closeSpeedPanel();
          this.closeAudioPanel();
          this.closeSubtitlePanel();
          this.paintChrome();
        }
        this.paintChrome();
        this.scheduleIdleHide();
      };

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openPanel.call(this);
      });
      for (const evt of ["pointerdown", "pointerup", "click"]) {
        panel.addEventListener(evt, (e) => e.stopPropagation());
      }

      // Keep the gear button highlighted while any of its children panels
      // are open.
      this.paintGear();
    },

    paintGear() {
      const ui = this.ui;
      if (!ui || !ui.btnGear) return;
      const open =
        (ui.gearPanel && !ui.gearPanel.hidden) ||
        (ui.speedPanel && !ui.speedPanel.hidden);
      ui.btnGear.classList.toggle("vpe-on", !!open);
    },
  });
})();
