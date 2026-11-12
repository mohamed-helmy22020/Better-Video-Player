(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el, svg, ICON, fmt, clamp } = VPE;

  function fmtT(t) {
    return Number.isFinite(t) ? fmt(t) : "--:--";
  }

  Object.assign(Player.prototype, {
    bindABLoop() {
      const ui = this.ui;
      if (!ui || !ui.row || ui.btnAB) return;

      this.abLoop = this.abLoop || {
        a: null,
        b: null,
        enabled: false,
        count: 0,
        done: 0,
      };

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

      const rowCount = el("div", "vpe-ab-row");
      const countLabel = el("span", "vpe-ab-count-label", "Repeats");
      const count = el("input", "vpe-ab-count");
      count.type = "number";
      count.min = "0";
      count.max = "999";
      count.step = "1";
      count.value = "0";
      count.title = "How many times to play A-B before stopping; 0 loops endlessly";
      rowCount.append(countLabel, count);

      const hint = el(
        "div",
        "vpe-ab-hint",
        "Set A and B, then loop plays between them. Repeats 0 = endless.",
      );
      panel.append(title, rowA, rowB, rowCtrl, rowCount, hint);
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
      ui.abCount = count;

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
          this.abLoop.enabled = false;
        }
        if (this.abLoop.a != null && this.abLoop.b != null) {
          this.abLoop.done = 0;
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
          this.abLoop.done = 0;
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
        if (!this.abLoop.enabled) this.abLoop.done = 0;
        this.abLoop.enabled = !this.abLoop.enabled;
        this.paintABLoop();
        this.showNote(this.abLoop.enabled ? "A-B loop on" : "A-B loop off");
      });
      clear.addEventListener("click", (e) => {
        e.stopPropagation();
        this.abLoop = {
          a: null,
          b: null,
          enabled: false,
          count: this.abLoop.count || 0,
          done: 0,
        };
        this.paintABLoop();
        this.showNote("A-B loop cleared");
      });
      count.addEventListener("change", (e) => {
        e.stopPropagation();
        const n = Math.min(
          999,
          Math.max(0, Math.floor(Number(e.target.value) || 0)),
        );
        e.target.value = String(n);
        this.abLoop.count = n;
        this.abLoop.done = 0;
        this.paintABLoop();
      });

      for (const evt of ["pointerdown", "pointerup", "click"]) {
        panel.addEventListener(evt, (e) => e.stopPropagation());
      }

      // Loop enforcement.
      this.v.addEventListener("timeupdate", () => {
        const L = this.abLoop;
        if (!L || !L.enabled || L.a == null || L.b == null) return;
        if (this.v.currentTime >= L.b) {
          if (L.count > 0) {
            L.done = (L.done || 0) + 1;
            if (L.done >= L.count) {
              L.enabled = false;
              this.paintABLoop();
              this.showNote("A-B loop complete");
              return;
            }
          }
          try {
            this.v.currentTime = L.a;
          } catch {
            /* ignore */
          }
          this.paintABLoop();
        }
      });

      this.paintABLoop();
    },

    setABPoint(which, time) {
      const now = Number.isFinite(time) ? time : this.v.currentTime;
      if (which === "a") {
        this.abLoop.a = now;
        if (this.abLoop.b != null && this.abLoop.a >= this.abLoop.b) {
          this.abLoop.b = null;
          this.abLoop.enabled = false;
        }
        if (this.abLoop.a != null && this.abLoop.b != null) {
          this.abLoop.done = 0;
          this.abLoop.enabled = true;
        }
        this.paintABLoop();
        this.showNote("A = " + fmtT(this.abLoop.a));
      } else {
        this.abLoop.b = now;
        if (this.abLoop.a != null && this.abLoop.b <= this.abLoop.a) {
          this.abLoop.a = null;
          this.abLoop.enabled = false;
        }
        if (this.abLoop.a != null && this.abLoop.b != null) {
          this.abLoop.done = 0;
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
      if (!L.enabled) L.done = 0;
      L.enabled = !L.enabled;
      if (
        L.enabled &&
        (this.v.currentTime < L.a || this.v.currentTime > L.b)
      ) {
        this.seekTo(L.a);
      }
      this.paintABLoop();
      this.showNote(L.enabled ? "A-B loop on" : "A-B loop off");
    },

    clearABLoop() {
      this.abLoop = {
        a: null,
        b: null,
        enabled: false,
        count: this.abLoop.count || 0,
        done: 0,
      };
      this.paintABLoop();
      this.showNote("A-B loop cleared");
    },

    paintABMarks() {
      const ui = this.ui;
      if (!ui || !ui.abMarks) return;
      const d = this.duration();
      const L = this.abLoop || {};
      const place = (mark, t) => {
        if (!mark) return;
        const valid = d > 0 && Number.isFinite(t);
        mark.hidden = !valid;
        if (valid) mark.style.left = clamp((t / d) * 100, 0, 100) + "%";
      };
      place(ui.abMarkA, L.a);
      place(ui.abMarkB, L.b);
      const range = ui.abRange;
      if (range) {
        const valid =
          d > 0 &&
          Number.isFinite(L.a) &&
          Number.isFinite(L.b) &&
          L.b > L.a;
        range.hidden = !valid;
        if (valid) {
          const left = clamp((L.a / d) * 100, 0, 100);
          const right = clamp((L.b / d) * 100, 0, 100);
          range.style.left = left + "%";
          range.style.width = Math.max(0, right - left) + "%";
        }
      }
    },

    paintABLoop() {
      const ui = this.ui;
      if (!ui) return;
      this.paintABMarks();
      if (!ui.btnAB) return;
      const L = this.abLoop || {
        a: null,
        b: null,
        enabled: false,
        count: 0,
        done: 0,
      };
      const progress =
        L.enabled && L.count > 0 ? " (" + (L.done || 0) + "/" + L.count + ")" : "";
      const remaining =
        L.enabled && L.count > 0
          ? Math.max(0, L.count - (L.done || 0))
          : 0;
      ui.btnAB.textContent =
        remaining > 0 ? "A-B \u00d7" + remaining : "A-B";
      ui.btnAB.classList.toggle("vpe-on", !!L.enabled);
      ui.btnAB.title =
        L.enabled && L.a != null && L.b != null
          ? "A-B loop: " + fmtT(L.a) + " - " + fmtT(L.b) + progress
          : "A-B loop";
      if (ui.abVals) {
        ui.abVals.a.textContent = fmtT(L.a);
        ui.abVals.b.textContent = fmtT(L.b);
      }
      if (ui.abCount && document.activeElement !== ui.abCount) {
        ui.abCount.value = String(L.count || 0);
      }
      const toggle = ui.abPanel
        ? ui.abPanel.querySelector(".vpe-ab-toggle")
        : null;
      if (toggle) {
        toggle.textContent = L.enabled ? "Loop on" + progress : "Loop off";
        toggle.classList.toggle("vpe-on", !!L.enabled);
      }
    },
  });
})();
