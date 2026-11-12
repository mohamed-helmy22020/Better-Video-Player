(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el, svg, ICON } = VPE;

  Object.assign(Player.prototype, {
    bindLoop() {
      const ui = this.ui;
      if (!ui || !ui.row || ui.btnLoop) return;

      const btn = el("button", "vpe-b vpe-btn-loop", svg(ICON.loop));
      btn.type = "button";
      btn.title = "Loop video";
      btn.setAttribute("aria-pressed", "false");

      // Sit next to the other playback controls, after the A-B loop group
      // when that group was already inserted.
      if (ui.btnPip && ui.btnPip.parentNode === ui.row) {
        ui.row.insertBefore(btn, ui.btnPip);
      } else if (ui.btnFs && ui.btnFs.parentNode === ui.row) {
        ui.row.insertBefore(btn, ui.btnFs);
      } else {
        ui.row.append(btn);
      }

      ui.btnLoop = btn;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleLoop();
      });

      this.paintLoop();
    },

    toggleLoop() {
      this.v.loop = !this.v.loop;
      this.paintLoop();
      this.showNote(this.v.loop ? "Loop on" : "Loop off");
    },

    paintLoop() {
      const ui = this.ui;
      if (!ui || !ui.btnLoop) return;
      const on = !!this.v.loop;
      ui.btnLoop.classList.toggle("vpe-on", on);
      ui.btnLoop.setAttribute("aria-pressed", on ? "true" : "false");
      ui.btnLoop.title = on ? "Loop video: on" : "Loop video: off";
      this.paintContextMenu();
    },
  });
})();
