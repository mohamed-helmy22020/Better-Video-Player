(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el, svg, ICON } = VPE;

  Object.assign(Player.prototype, {
    bindPinned() {
      const ui = this.ui;
      if (!ui || !ui.row || ui.btnPin) return;

      const btn = el("button", "vpe-b vpe-btn-pin", svg(ICON.pin));
      btn.type = "button";
      btn.title = "Pin controls (keep bar visible)";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.togglePinned();
      });

      if (ui.btnFs && ui.btnFs.parentNode === ui.row) {
        ui.row.insertBefore(btn, ui.btnFs);
      } else if (ui.btnPip && ui.btnPip.parentNode === ui.row) {
        ui.row.insertBefore(btn, ui.btnPip);
      } else {
        ui.row.append(btn);
      }
      ui.btnPin = btn;
      this.paintPinned();
    },

    togglePinned() {
      this.pinned = !this.pinned;
      this.paintPinned();
      this.pushSettings();
      this.showNote(this.pinned ? "Controls pinned" : "Controls auto-hide");
      this.paintChrome();
      this.scheduleIdleHide();
    },

    paintPinned() {
      const ui = this.ui;
      if (!ui || !ui.btnPin) return;
      ui.btnPin.classList.toggle("vpe-on", !!this.pinned);
      ui.btnPin.title = this.pinned
        ? "Unpin controls (auto-hide)"
        : "Pin controls (keep bar visible)";
      ui.btnPin.setAttribute("aria-pressed", this.pinned ? "true" : "false");
    },
  });
})();
