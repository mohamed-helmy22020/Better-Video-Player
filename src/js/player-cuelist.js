(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el, fmt } = VPE;

  Object.assign(Player.prototype, {
    bindCueList() {
      const ui = this.ui;
      if (!ui || !ui.subWrap || ui.btnCueList) return;

      const btn = el("button", "vpe-b vpe-btn-cuelist", "List");
      btn.type = "button";
      btn.title = "Cue list";

      const panel = el("div", "vpe-cuelist-panel");
      panel.hidden = true;

      const header = el("div", "vpe-cuelist-header");
      const title = el("div", "vpe-cuelist-title", "Cues");
      const closeBtn = el("button", "vpe-cuelist-close", "\u00d7");
      closeBtn.type = "button";
      closeBtn.title = "Close cue list";
      header.append(title, closeBtn);

      const search = el("input", "vpe-cuelist-search");
      search.type = "search";
      search.placeholder = "Search cues\u2026";

      const list = el("div", "vpe-cuelist-list");

      panel.append(header, search, list);

      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closeCueList();
        this.paintChrome();
        this.scheduleIdleHide();
      });

      if (ui.btnSub && ui.btnSub.parentNode === ui.subWrap) {
        ui.subWrap.insertBefore(btn, ui.subPanel || null);
      } else {
        ui.subWrap.append(btn);
      }
      ui.subWrap.append(panel);

      ui.btnCueList = btn;
      ui.cueListPanel = panel;
      ui.cueListSearch = search;
      ui.cueListList = list;
      this.cueListQuery = "";

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleCueList();
      });

      search.addEventListener("input", (e) => {
        e.stopPropagation();
        this.cueListQuery = String(search.value || "");
        this.filterCueList();
      });

      for (const evt of ["pointerdown", "pointerup", "click"]) {
        panel.addEventListener(evt, (e) => e.stopPropagation());
      }

      this.paintCueList();
    },

    /** Toggle the cue side panel; the right-click menu uses this too. */
    toggleCueList() {
      const ui = this.ui;
      if (!ui || !ui.cueListPanel) return;
      const nextOpen = ui.cueListPanel.hidden;
      ui.cueListPanel.hidden = !nextOpen;
      if (nextOpen) {
        // Only one popover at a time, exactly like the bar buttons.
        this.closeSpeedPanel();
        this.closeAudioPanel();
        this.closeSubtitlePanel();
        this.closeSubtitleQuickPanel();
        this.renderCueList();
        this.syncCueListScroll();
      }
      this.paintCueList();
      this.paintChrome();
      this.scheduleIdleHide();
    },

    closeCueList() {
      const ui = this.ui;
      if (ui && ui.cueListPanel) ui.cueListPanel.hidden = true;
      if (ui && ui.btnCueList) {
        ui.btnCueList.classList.remove("vpe-on");
        ui.btnCueList.setAttribute("aria-expanded", "false");
      }
    },

    renderCueList() {
      const ui = this.ui;
      if (!ui || !ui.cueListList) return;
      const list = ui.cueListList;
      list.textContent = "";
      const track = this.activeSubtitle;
      const cues =
        track && track.cues && typeof track.cues.length === "number"
          ? Array.from(track.cues)
          : [];
      if (!cues.length) {
        const empty = el("div", "vpe-cuelist-empty", "No cues");
        list.append(empty);
        return;
      }
      cues.forEach((cue, idx) => {
        const item = el("button", "vpe-cuelist-item");
        item.type = "button";
        const time = el("span", "vpe-cuelist-time", fmt(cue.startTime));
        const text = el("span", "vpe-cuelist-text");
        text.textContent = String(cue.text || "").replace(/<[^>]*>/g, "");
        item.append(time, text);
        item.dataset.index = String(idx);
        item.addEventListener("click", (e) => {
          e.stopPropagation();
          this.seekTo(cue.startTime);
          this.savePosition();
        });
        list.append(item);
      });
      this.filterCueList();
    },

    filterCueList() {
      const ui = this.ui;
      if (!ui || !ui.cueListList) return;
      const q = String(this.cueListQuery || "").trim().toLowerCase();
      const items = Array.from(ui.cueListList.querySelectorAll(".vpe-cuelist-item"));
      items.forEach((item) => {
        if (!q) {
          item.hidden = false;
          return;
        }
        item.hidden = !item.textContent.toLowerCase().includes(q);
      });
    },

    syncCueListScroll() {
      const ui = this.ui;
      if (!ui || !ui.cueListPanel || ui.cueListPanel.hidden) return;
      const track = this.activeSubtitle;
      if (!track || !track.cues) return;
      const t = this.v.currentTime;
      const cues = Array.from(track.cues);
      let activeIdx = -1;
      for (let i = 0; i < cues.length; i++) {
        if (t >= cues[i].startTime && t <= cues[i].endTime) {
          activeIdx = i;
          break;
        }
      }
      if (activeIdx < 0) {
        // nearest upcoming
        for (let i = 0; i < cues.length; i++) {
          if (cues[i].startTime > t) {
            activeIdx = Math.max(0, i - 1);
            break;
          }
        }
      }
      const items = Array.from(ui.cueListList.querySelectorAll(".vpe-cuelist-item"));
      items.forEach((it, i) => it.classList.toggle("vpe-cuelist-active", i === activeIdx));
      if (activeIdx >= 0 && items[activeIdx] && !items[activeIdx].hidden) {
        try {
          items[activeIdx].scrollIntoView({ block: "nearest" });
        } catch {
          /* ignore */
        }
      }
    },

    paintCueList() {
      const ui = this.ui;
      if (!ui || !ui.btnCueList) return;
      const open = ui.cueListPanel && !ui.cueListPanel.hidden;
      ui.btnCueList.classList.toggle("vpe-on", !!open);
      ui.btnCueList.setAttribute("aria-expanded", open ? "true" : "false");
    },

    closeSubtitleQuickPanel() {
      const ui = this.ui;
      if (ui && ui.subQuickPanel) {
        ui.subQuickPanel.hidden = true;
        if (ui.subQuickBtn) ui.subQuickBtn.classList.remove("vpe-on");
      }
    },
  });
})();
