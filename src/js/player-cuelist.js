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
      const tools = el("div", "vpe-cuelist-tools");
      const fontDec = el("button", "vpe-cuelist-font", "A\u2212");
      fontDec.type = "button";
      fontDec.title = "Smaller cue text";
      const fontInc = el("button", "vpe-cuelist-font", "A+");
      fontInc.type = "button";
      fontInc.title = "Larger cue text";
      const closeBtn = el("button", "vpe-cuelist-close", "\u00d7");
      closeBtn.type = "button";
      closeBtn.title = "Close cue list";
      tools.append(fontDec, fontInc, closeBtn);
      header.append(title, tools);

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
      fontDec.addEventListener("click", (e) => {
        e.stopPropagation();
        this.adjustCueListFont(-1);
      });
      fontInc.addEventListener("click", (e) => {
        e.stopPropagation();
        this.adjustCueListFont(1);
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
      this.applyCueListFontSize();

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleCueList();
      });

      search.addEventListener("input", (e) => {
        e.stopPropagation();
        this.cueListQuery = String(search.value || "");
        this.filterCueList();
      });

      // One delegated handler for every row. The cue list can hold thousands
      // of cues, so per-row listeners would be both slow and short-lived.
      list.addEventListener("click", (e) => {
        const target = e.target instanceof Element ? e.target : null;
        const row = target ? target.closest(".vpe-cuelist-item") : null;
        if (!row || !list.contains(row)) return;
        e.stopPropagation();
        if (target.closest(".vpe-cuelist-copy")) {
          this.copyCueText(Number(row.dataset.index));
          return;
        }
        if (target.closest(".vpe-cuelist-lookup")) {
          const cue = this.cueListCues()[Number(row.dataset.index)];
          if (cue) this.openCueLookup(cue);
          return;
        }
        const cue = this.cueListCues()[Number(row.dataset.index)];
        if (!cue) return;
        this.seekTo(cue.startTime);
        this.savePosition();
      });

      list.addEventListener("dblclick", (e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (
          !target ||
          target.closest(".vpe-cuelist-copy") ||
          target.closest(".vpe-cuelist-lookup")
        )
          return;
        const row = target.closest(".vpe-cuelist-item");
        if (!row || !list.contains(row)) return;
        const cue = this.cueListCues()[Number(row.dataset.index)];
        if (!cue || !this.openCueLookup(cue)) return;
        e.preventDefault();
        e.stopPropagation();
      });

      for (const evt of ["pointerdown", "pointerup", "click"]) {
        panel.addEventListener(evt, (e) => e.stopPropagation());
      }
      panel.addEventListener(
        "pointerdown",
        (e) => {
          const t = e.target instanceof Element ? e.target : null;
          if (this.ui.context.hidden) return;
          if (t && t.closest(".vpe-context")) return;
          this.closeContextMenu();
        },
        true,
      );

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

    cueListCues() {
      const track = this.activeSubtitle;
      return track && track.cues && typeof track.cues.length === "number"
        ? Array.from(track.cues)
        : [];
    },

    renderCueList() {
      const ui = this.ui;
      if (!ui || !ui.cueListList) return;
      const list = ui.cueListList;
      list.textContent = "";
      const cues = this.cueListCues();
      if (!cues.length) {
        const empty = el("div", "vpe-cuelist-empty", "No cues");
        list.append(empty);
        return;
      }
      cues.forEach((cue, idx) => {
        const item = el("div", "vpe-cuelist-item");
        item.dataset.index = String(idx);

        const jump = el("button", "vpe-cuelist-jump");
        jump.type = "button";
        const time = el("span", "vpe-cuelist-time", fmt(cue.startTime));
        const text = el("span", "vpe-cuelist-text");
        text.textContent = this.cuePlainText(cue);
        if (this.cueLookupEnabled()) {
          item.classList.add("vpe-cuelist-linkable");
          jump.title = "Double-click to open this cue";
        }
        jump.append(time, text);

        const copy = el("button", "vpe-cuelist-copy", "Copy");
        copy.type = "button";
        copy.title = "Copy cue text";
        copy.setAttribute("aria-label", "Copy this cue");

        const lookup = el("button", "vpe-cuelist-lookup", "Look up");
        lookup.type = "button";
        lookup.title = "Open cue lookup";
        lookup.setAttribute("aria-label", "Open cue lookup for this cue");
        if (!this.cueLookupEnabled()) lookup.hidden = true;

        const actions = el("div", "vpe-cuelist-actions");
        actions.append(copy, lookup);
        item.append(jump, actions);
        list.append(item);
      });
      this.filterCueList();
    },

    async copyCueText(index) {
      const cue = this.cueListCues()[index];
      if (!cue) return;
      const text = this.cuePlainText(cue);
      if (!text) return;
      let ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (!ok) {
        // Plain http pages have no async clipboard; fall back to the old
        // textarea trick rather than failing the copy outright.
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.append(ta);
        ta.select();
        try {
          ok = document.execCommand("copy");
        } catch {
          ok = false;
        }
        ta.remove();
      }
      this.showNote(ok ? "Cue copied" : "Copy failed");
    },

    /**
     * Repaint one cue's text, wrapping every case-insensitive query match in
     * a <mark>. Cue text is untrusted, so this builds text nodes instead of
     * interpolating into innerHTML.
     */
    paintCueListMatch(node, text) {
      const q = String(this.cueListQuery || "").trim();
      node.textContent = "";
      if (!q) {
        node.textContent = text;
        return;
      }
      const haystack = text.toLowerCase();
      const needle = q.toLowerCase();
      let from = 0;
      let at = haystack.indexOf(needle);
      while (at !== -1) {
        if (at > from) {
          node.append(document.createTextNode(text.slice(from, at)));
        }
        const mark = document.createElement("mark");
        mark.className = "vpe-cuelist-mark";
        mark.textContent = text.slice(at, at + needle.length);
        node.append(mark);
        from = at + needle.length;
        at = haystack.indexOf(needle, from);
      }
      if (from < text.length) {
        node.append(document.createTextNode(text.slice(from)));
      }
    },

    filterCueList() {
      const ui = this.ui;
      if (!ui || !ui.cueListList) return;
      const q = String(this.cueListQuery || "").trim().toLowerCase();
      const items = Array.from(ui.cueListList.querySelectorAll(".vpe-cuelist-item"));
      items.forEach((item) => {
        const text = item.querySelector(".vpe-cuelist-text");
        const plain = text ? text.textContent : "";
        const match = !q || plain.toLowerCase().includes(q);
        item.hidden = !match;
        // Rewriting every match on every keystroke is expensive for a long
        // cue list, so leave rows already painted for this query alone.
        const painted = text ? text.dataset.match || "" : "";
        if (text && match && painted !== q) {
          this.paintCueListMatch(text, plain);
          if (q) text.dataset.match = q;
          else delete text.dataset.match;
        }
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
          // Keep the live cue in the middle of the viewport, not merely
          // visible at the nearest edge.
          items[activeIdx].scrollIntoView({ block: "center" });
        } catch {
          /* ignore */
        }
      }
    },

    applyCueListFontSize() {
      const ui = this.ui;
      if (!ui || !ui.cueListPanel) return;
      const size = Math.min(
        22,
        Math.max(10, Number(this.cueListFontSize) || 12),
      );
      this.cueListFontSize = size;
      ui.cueListPanel.style.setProperty(
        "--vpe-cuelist-font-size",
        size + "px",
      );
    },

    adjustCueListFont(delta) {
      const next = Math.min(
        22,
        Math.max(10, (Number(this.cueListFontSize) || 12) + delta),
      );
      if (next === this.cueListFontSize) return;
      this.cueListFontSize = next;
      this.applyCueListFontSize();
      this.pushSettings();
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
