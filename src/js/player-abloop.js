(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el, svg, ICON, fmt } = VPE;

  function fmtT(t) {
    return Number.isFinite(t) ? fmt(t) : "--:--";
  }

  Object.assign(Player.prototype, {
    bindABLoop() {
      const ui = this.ui;
      if (!ui || !ui.row || ui.btnAB) return;

      this.abLoop = this.abLoop || { a: null, b: null, enabled: false };

      const wrap = el("div", "vpe-ab-wrap");
      const btn = el("button", "vpe-b vpe-btn-ab", "A-B");
      btn.title = "A-B loop";
      btn.type = "button";

      const panel = el("div", "vpe-ab-panel");
      panel.hidden = true;

      const title = el("div", "vpe-ab-title", "A-B loop");

      const rowA = el("div", "vpe-ab-row");
      const btnA = el("button", "vpe-ab-set", "Set A");
      btnA.type = "button";
      const valA = el("span", "vpe-ab-val", "--:--");
      rowA.append(btnA, valA);

      const rowB = el("div", "vpe-ab-row");
      const btnB = el("button", "vpe-ab-set", "Set B");
      btnB.type = "button";
      const valB = el("span", "vpe-ab-val", "--:--");
      rowB.append(btnB, valB);

      const rowCtrl = el("div", "vpe-ab-row vpe-ab-ctrl");
      const toggle = el("button", "vpe-ab-toggle", "Loop off");
      toggle.type = "button";
      const clear = el("button", "vpe-ab-clear", "Clear");
      clear.type = "button";
      rowCtrl.append(toggle, clear);

      const hint = el("div", "vpe-ab-hint", "Set A and B, then loop plays between them.");
      panel.append(title, rowA, rowB, rowCtrl, hint);
      wrap.append(btn, panel);

      if (ui.btnPip && ui.btnPip.parentNode === ui.row) {
        ui.row.insertBefore(wrap, ui.btnPip);
      } else if (ui.btnFs && ui.btnFs.parentNode === ui.row) {
        ui.row.insertBefore(wrap, ui.btnFs);
      } else {
        ui.row.append(wrap);
      }

      ui.btnAB = btn;
      ui.abWrap = wrap;
      ui.abPanel = panel;
      ui.abVals = { a: valA, b: valB };

      const openPanel = () => {
        const open = panel.hidden;
        panel.hidden = !open;
        btn.classList.toggle("vpe-on", open);
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          this.closeSpeedPanel();
          this.closeAudioPanel();
          this.closeSubtitlePanel();
          this.paintABLoop();
        }
        this.paintChrome();
        this.scheduleIdleHide();
      };

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openPanel.call(this);
      });

      btnA.addEventListener("click", (e) => {
        e.stopPropagation();
        this.abLoop.a = this.v.currentTime;
        if (
          this.abLoop.b != null &&
          this.abLoop.a >= this.abLoop.b
        ) {
          this.abLoop.b = null;
        }
        if (this.abLoop.a != null && this.abLoop.b != null) {
          this.abLoop.enabled = true;
        }
        this.paintABLoop();
        this.showNote("A = " + fmtT(this.abLoop.a));
      });
      btnB.addEventListener("click", (e) => {
        e.stopPropagation();
        this.abLoop.b = this.v.currentTime;
        if (
          this.abLoop.a != null &&
          this.abLoop.b <= this.abLoop.a
        ) {
          this.abLoop.a = null;
          this.abLoop.enabled = false;
        }
        if (this.abLoop.a != null && this.abLoop.b != null) {
          this.abLoop.enabled = true;
        }
        this.paintABLoop();
        this.showNote("B = " + fmtT(this.abLoop.b));
      });
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.abLoop.a == null || this.abLoop.b == null) {
          this.showNote("Set A and B first");
          return;
        }
        this.abLoop.enabled = !this.abLoop.enabled;
        this.paintABLoop();
        this.showNote(this.abLoop.enabled ? "A-B loop on" : "A-B loop off");
      });
      clear.addEventListener("click", (e) => {
        e.stopPropagation();
        this.abLoop = { a: null, b: null, enabled: false };
        this.paintABLoop();
        this.showNote("A-B loop cleared");
      });

      for (const evt of ["pointerdown", "pointerup", "click"]) {
        panel.addEventListener(evt, (e) => e.stopPropagation());
      }

      // Loop enforcement.
      this.v.addEventListener("timeupdate", () => {
        const L = this.abLoop;
        if (!L || !L.enabled || L.a == null || L.b == null) return;
        if (this.v.currentTime >= L.b) {
          try {
            this.v.currentTime = L.a;
          } catch {
            /* ignore */
          }
        }
      });

      this.paintABLoop();
    },

    setABPoint(which) {
      if (which === "a") {
        this.abLoop.a = this.v.currentTime;
        if (this.abLoop.b != null && this.abLoop.a >= this.abLoop.b) {
          this.abLoop.b = null;
          this.abLoop.enabled = false;
        }
        if (this.abLoop.a != null && this.abLoop.b != null) {
          this.abLoop.enabled = true;
        }
        this.paintABLoop();
        this.showNote("A = " + fmtT(this.abLoop.a));
      } else {
        this.abLoop.b = this.v.currentTime;
        if (this.abLoop.a != null && this.abLoop.b <= this.abLoop.a) {
          this.abLoop.a = null;
          this.abLoop.enabled = false;
        }
        if (this.abLoop.a != null && this.abLoop.b != null) {
          this.abLoop.enabled = true;
        }
        this.paintABLoop();
        this.showNote("B = " + fmtT(this.abLoop.b));
      }
    },

    toggleABLoop() {
      const L = this.abLoop;
      if (L.a == null || L.b == null) {
        this.showNote("Set A and B first");
        return;
      }
      L.enabled = !L.enabled;
      this.paintABLoop();
      this.showNote(L.enabled ? "A-B loop on" : "A-B loop off");
    },

    clearABLoop() {
      this.abLoop = { a: null, b: null, enabled: false };
      this.paintABLoop();
      this.showNote("A-B loop cleared");
    },

    paintABLoop() {
      const ui = this.ui;
      if (!ui || !ui.btnAB) return;
      const L = this.abLoop || { a: null, b: null, enabled: false };
      ui.btnAB.classList.toggle("vpe-on", !!L.enabled);
      ui.btnAB.title =
        L.enabled && L.a != null && L.b != null
          ? "A-B loop: " + fmtT(L.a) + " - " + fmtT(L.b)
          : "A-B loop";
      if (ui.abVals) {
        ui.abVals.a.textContent = fmtT(L.a);
        ui.abVals.b.textContent = fmtT(L.b);
      }
      const toggle = ui.abPanel
        ? ui.abPanel.querySelector(".vpe-ab-toggle")
        : null;
      if (toggle) {
        toggle.textContent = L.enabled ? "Loop on" : "Loop off";
        toggle.classList.toggle("vpe-on", !!L.enabled);
      }
    },
  });
})();
