(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- right-click menu ---------------- */

    /**
     * The menu is the control bar in vertical form. It floats free of the bar
     * so it works even while the chrome is tucked away, and it is rebuilt from
     * the current state each time it opens.
     */
    openContextMenu(x, y) {
      const menu = this.ui.context;
      this.contextReturnFocus =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      // One popover at a time: an open bar panel would overlap the menu and
      // its trigger would stay highlighted behind it.
      this.closeSpeedPanel();
      this.closeAudioPanel();
      this.closeSubtitlePanel();
      this.contextSubtitleOpen = false;
      if (this.ui.keys.hidden === false) this.toggleKeys();
      this.wake();

      const px = Number.isFinite(x) ? x : window.innerWidth / 2;
      const py = Number.isFinite(y) ? y : window.innerHeight / 2;
      menu.style.left = Math.round(px) + "px";
      menu.style.top = Math.round(py) + "px";
      menu.hidden = false;
      this.paintContextMenu();

      // Measure after the rows exist, then keep the whole menu on screen. The
      // CSS max-width/max-height keep this clamp well defined on tiny windows.
      const r = menu.getBoundingClientRect();
      const pad = 8;
      menu.style.left =
        Math.round(
          clamp(px, pad, Math.max(pad, window.innerWidth - r.width - pad)),
        ) + "px";
      menu.style.top =
        Math.round(
          clamp(py, pad, Math.max(pad, window.innerHeight - r.height - pad)),
        ) + "px";

      const first = menu.querySelector(".vpe-context-item");
      if (first) first.focus({ preventScroll: true });
      this.paintChrome();
      this.scheduleIdleHide();
    },

    openCueContextMenu(x, y, index) {
      this.contextMenuMode = "cue";
      this.cueContextMenuIndex = Number(index);
      this.openContextMenu(x, y);
    },

    openProgressContextMenu(x, y) {
      this.contextMenuMode = "progress";
      this.progressContextMenuTime = this.timeFromX(x);
      this.openContextMenu(x, y);
    },

    closeContextMenu(restoreFocus = false) {
      if (this.ui.context.hidden) return;
      this.ui.context.hidden = true;
      this.ui.context.textContent = "";
      this.contextSubtitleOpen = false;
      this.contextMenuMode = "main";
      this.closeContextSubtitlePanel();
      const prev = this.contextReturnFocus;
      this.contextReturnFocus = null;
      if (
        restoreFocus &&
        prev &&
        prev.isConnected &&
        typeof prev.focus === "function"
      ) {
        prev.focus({ preventScroll: true });
      }
      this.paintChrome();
      this.scheduleIdleHide();
    },

    /** Rebuild the rows so labels and icons match the current player state. */
    paintContextMenu() {
      const menu = this.ui.context;
      if (menu.hidden) return;

      // A repaint can happen while the menu is open (play, pause, volume...).
      // Keep keyboard focus on the same row instead of dropping it to <body>.
      const focusIndex = menu.contains(document.activeElement)
        ? Array.from(menu.querySelectorAll(".vpe-context-item")).indexOf(
            document.activeElement,
          )
        : -1;

      const v = this.v;
      const playing = !v.paused && !v.ended;
      const muted = v.muted || v.volume === 0;
      const rate = Math.round(v.playbackRate * 100) / 100;
      const saving = this.savingEnabled();
      const tracks = this.audioTracks();
      const audioIndex = Math.max(
        0,
        tracks.findIndex((t) => t.enabled),
      );
      const audio = tracks.length
        ? this.audioTrackParts(tracks[audioIndex], audioIndex).name
        : "";
      const subTracks = this.subtitleTracks();
      const subtitle = this.activeSubtitle
        ? this.subtitleParts(
            this.activeSubtitle,
            subTracks.indexOf(this.activeSubtitle),
          ).name
        : "Off";
      const inPip = !!document.pictureInPictureElement;
      const fullscreen = !!document.fullscreenElement;

      menu.textContent = "";
      const add = (row) => menu.append(this.contextRow(row));
      const separator = () => menu.append(el("div", "vpe-context-sep"));

      if (this.contextMenuMode === "cue") {
        const idx = this.cueContextMenuIndex;
        const cues = this.cueListCues();
        const cue = cues[idx];
        if (cue) {
          add({
            text: "\u2192",
            label: "Go to cue",
            hint: "",
            onSelect: () => {
              this.seekTo(cue.startTime);
              this.savePosition();
            },
          });
        }
        add({
          text: "C",
          label: "Copy cue",
          hint: "",
          onSelect: () => this.copyCueText(idx),
        });
        if (cue && this.cueLookupEnabled()) {
          add({
            text: "L",
            label: "Look up cue",
            hint: "",
            onSelect: () => this.openCueLookup(cue),
          });
        }

        if (focusIndex >= 0) {
          const items = menu.querySelectorAll(".vpe-context-item");
          const next = items[Math.min(focusIndex, items.length - 1)];
          if (next) next.focus({ preventScroll: true });
        }
        return;
      }

      if (this.contextMenuMode === "progress") {
        add({
          text: "A",
          label: "Set A",
          hint: "I",
          onSelect: () => this.setABPoint("a", this.progressContextMenuTime),
        });
        add({
          text: "B",
          label: "Set B",
          hint: "O",
          onSelect: () => this.setABPoint("b", this.progressContextMenuTime),
        });
        add({
          text: "X",
          label: "Clear A and B",
          hint: "",
          onSelect: () => this.clearABLoop(),
        });

        if (focusIndex >= 0) {
          const items = menu.querySelectorAll(".vpe-context-item");
          const next = items[Math.min(focusIndex, items.length - 1)];
          if (next) next.focus({ preventScroll: true });
        }
        return;
      }

      add({
        icon: playing ? ICON.pause : ICON.play,
        label: playing ? "Pause" : "Play",
        hint: "Space",
        onSelect: () => this.togglePlay(),
      });
      add({
        text: "\u2212" + this.skipStep,
        label: "Back " + this.skipStep + " seconds",
        hint: "J",
        onSelect: () => this.skip(-this.skipStep),
      });
      add({
        text: "+" + this.skipStep,
        label: "Forward " + this.skipStep + " seconds",
        hint: "L",
        onSelect: () => this.skip(this.skipStep),
      });
      separator();
      add({
        icon: saving ? ICON.saveOn : ICON.saveOff,
        label: saving ? "Turn off position saving" : "Turn on position saving",
        hint: "S",
        onSelect: () => this.toggleSaving(),
      });
      // Mirror the bar exactly: the audio picker only exists with more than one
      // track, and the PiP button is removed when the browser cannot do it.
      if (this.ui.audioWrap.hidden === false) {
        add({
          icon: ICON.audio,
          label: "Audio track",
          sub: audio,
          hint: "A",
          onSelect: () => this.toggleAudioPanel(),
        });
      }
      const subItem = el("button", "vpe-context-item");
      subItem.type = "button";
      subItem.setAttribute("role", "menuitem");
      const subIcon = el("span", "vpe-context-icon");
      subIcon.innerHTML = svg(ICON.subtitle);
      const subBody = el("span", "vpe-context-body");
      const subLabel = el("span", "vpe-context-label");
      subLabel.textContent = "Subtitles";
      subBody.append(subLabel);
      if (subtitle) {
        const subSecondary = el("span", "vpe-context-sub");
        subSecondary.textContent = subtitle;
        subBody.append(subSecondary);
      }
      const subHint = el("span", "vpe-context-hint");
      subHint.textContent = "C";
      subItem.append(subIcon, subBody, subHint);
      subItem.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleContextSubtitlePanel();
      });
      menu.append(subItem);
      add({
        icon: ICON.list,
        label: "Cue list",
        hint: "",
        onSelect: () => this.toggleCueList(),
      });
      add({
        icon: ICON.loop,
        label: this.v.loop ? "Turn off looping" : "Loop video",
        hint: "",
        onSelect: () => this.toggleLoop(),
      });
      add({
        icon: muted ? ICON.volMute : ICON.volMax,
        label: muted ? "Unmute" : "Mute",
        hint: "M",
        onSelect: () => this.toggleMute(),
      });
      separator();
      if (this.ui.btnPip.isConnected) {
        add({
          icon: ICON.pip,
          label: inPip ? "Exit picture in picture" : "Picture in picture",
          hint: "P",
          onSelect: () => this.togglePip(),
        });
      }
      add({
        icon: fullscreen ? ICON.fsExit : ICON.fsEnter,
        label: fullscreen ? "Exit fullscreen" : "Fullscreen",
        hint: "F",
        onSelect: () => this.toggleFullscreen(),
      });
      add({
        icon: ICON.pin,
        label: this.pinned ? "Unpin controls" : "Pin controls",
        hint: "",
        onSelect: () => this.togglePinned(),
      });
      add({
        icon: ICON.screenshot,
        label: "Screenshot",
        hint: "",
        onSelect: () => this.takeScreenshot(),
      });
      add({
        text: "?",
        label: "Keyboard shortcuts",
        hint: "?",
        onSelect: () => this.toggleKeys(),
      });

      if (focusIndex >= 0) {
        const items = menu.querySelectorAll(".vpe-context-item");
        const next = items[Math.min(focusIndex, items.length - 1)];
        if (next) next.focus({ preventScroll: true });
      }
    },

    contextRow({ icon, text, label, sub, hint, onSelect }) {
      const item = el("button", "vpe-context-item");
      item.type = "button";
      item.setAttribute("role", "menuitem");

      const glyph = el("span", "vpe-context-icon");
      if (icon) glyph.innerHTML = svg(icon);
      else glyph.textContent = text || "";

      const body = el("span", "vpe-context-body");
      const main = el("span", "vpe-context-label");
      main.textContent = label;
      body.append(main);
      if (sub) {
        const secondary = el("span", "vpe-context-sub");
        secondary.textContent = sub;
        body.append(secondary);
      }

      const key = el("span", "vpe-context-hint");
      key.textContent = hint || "";

      item.append(glyph, body, key);
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closeContextMenu();
        onSelect();
      });
      return item;
    },

    contextSubtitleRow(name, sub, active, onSelect, removable) {
      const wrap = el("div", "vpe-context-subrow");
      const item = el(
        "button",
        "vpe-context-item" + (active ? " vpe-active" : ""),
      );
      item.type = "button";
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", active ? "true" : "false");

      const glyph = el("span", "vpe-context-icon");
      glyph.textContent = active ? "\u2713" : "";

      const body = el("span", "vpe-context-body");
      const main = el("span", "vpe-context-label");
      main.textContent = name;
      body.append(main);
      if (sub) {
        const secondary = el("span", "vpe-context-sub");
        secondary.textContent = sub;
        body.append(secondary);
      }

      const key = el("span", "vpe-context-hint");
      key.textContent = "";

      item.append(glyph, body, key);
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelect();
      });
      wrap.append(item);

      if (removable) {
        const rm = el("button", "vpe-context-remove", "\u00d7");
        rm.type = "button";
        rm.title = "Remove this subtitle";
        rm.addEventListener("click", (e) => {
          e.stopPropagation();
          this.removeSubtitle(removable);
          this.contextSubtitleOpen = true;
          this.paintContextMenu();
        });
        wrap.append(rm);
      }
      return wrap;
    },

    toggleContextSubtitlePanel() {
      if (this.ui.contextSubPanel && !this.ui.contextSubPanel.hidden) {
        this.closeContextSubtitlePanel();
      } else {
        this.openContextSubtitlePanel();
      }
    },

    openContextSubtitlePanel() {
      const ui = this.ui;
      if (!ui.contextSubPanel) {
        const panel = el("div", "vpe-ctx-sub-panel");
        const list = el("div", "vpe-ctx-sub-list");
        const add = el("button", "vpe-sub-add", "&#43;&nbsp;Add subtitle file&hellip;");
        add.type = "button";

        // Sync controls mirror the bar's subtitle panel.
        const syncWrap = el("div", "vpe-sub-sync");
        const syncLabel = el("span", "vpe-sub-sync-label", "Sync");
        const syncDec = el("button", "vpe-sub-sync-step", "&minus;");
        syncDec.type = "button";
        const syncVal = el("input", "vpe-sub-sync-val");
        syncVal.type = "number";
        syncVal.step = "0.1";
        syncVal.min = "-10";
        syncVal.max = "10";
        const syncInc = el("button", "vpe-sub-sync-step", "+");
        syncInc.type = "button";
        const syncReset = el("button", "vpe-sub-sync-reset", "Reset");
        syncReset.type = "button";
        syncWrap.append(syncLabel, syncDec, syncVal, syncInc, syncReset);

        panel.append(list, add, syncWrap);
        ui.ui.append(panel);
        ui.contextSubSync = { val: syncVal };

        const applySync = () => {
          const n = Number(syncVal.value);
          if (Number.isFinite(n)) this.adjustSubtitleSync(n - this.subtitleDelay);
        };
        syncDec.addEventListener("click", (e) => {
          e.stopPropagation();
          this.adjustSubtitleSync(-0.1);
        });
        syncInc.addEventListener("click", (e) => {
          e.stopPropagation();
          this.adjustSubtitleSync(0.1);
        });
        syncReset.addEventListener("click", (e) => {
          e.stopPropagation();
          this.subtitleDelay = 0;
          this.paintSubtitleSync();
          this.pushSettings();
          this.savePosition();
          this.subCueKey = null;
          this.updateSubtitleText();
          syncVal.value = "0.0";
          this.showNote("Subtitle sync reset");
        });
        syncVal.addEventListener("change", (e) => {
          e.stopPropagation();
          applySync();
        });
        syncVal.addEventListener("wheel", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.adjustSubtitleSync(e.deltaY < 0 ? 0.1 : -0.1);
        }, { passive: false });
        for (const evt of ["pointerdown", "pointerup", "click"]) {
          syncWrap.addEventListener(evt, (e) => e.stopPropagation());
        }
        ui.contextSubPanel = panel;
        ui.contextSubList = list;
        add.addEventListener("click", (e) => {
          e.stopPropagation();
          if (ui.subFile) ui.subFile.click();
        });
      }
      const panel = ui.contextSubPanel;
      const list = ui.contextSubList;
      this.renderContextSubtitlePanel(list);

      panel.hidden = false;
      if (ui.contextSubSync && ui.contextSubSync.val) {
        ui.contextSubSync.val.value = this.subtitleDelay.toFixed(1);
      }
      this.paintContextSubtitlePanel();

      const menu = ui.context;
      const mr = menu.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      // Align with the Subtitles row in the context menu, not the menu top.
      const subRow = Array.from(menu.querySelectorAll(".vpe-context-item")).find(
        (el) => /^Subtitles/.test(el.textContent.trim()),
      );
      const anchor = subRow ? subRow.getBoundingClientRect() : mr;
      let left = mr.right + 8;
      if (left + pr.width > window.innerWidth - 8) {
        left = mr.left - pr.width - 8;
      }
      let top = anchor.top;
      if (top + pr.height > window.innerHeight - 8) {
        top = Math.max(8, window.innerHeight - pr.height - 8);
      }
      if (top < 8) top = 8;
      panel.style.left = Math.round(left) + "px";
      panel.style.top = Math.round(top) + "px";
    },

    closeContextSubtitlePanel() {
      const ui = this.ui;
      if (ui && ui.contextSubPanel) ui.contextSubPanel.hidden = true;
    },

    renderContextSubtitlePanel(list) {
      const ui = this.ui;
      const target = list || (ui && ui.contextSubList);
      if (!target) return;
      target.textContent = "";
      target.append(
        this.subtitleRow("Off", "", !this.activeSubtitle, () => {
          this.selectSubtitle(null);
          if (this.ui.context && !this.ui.context.hidden) this.paintContextMenu();
          if (this.ui.contextSubList) this.renderContextSubtitlePanel(this.ui.contextSubList);
        }, null),
      );
      this.subtitleTracks().forEach((track, i) => {
        const p = this.subtitleParts(track, i);
        const removable = this.externalSubs.has(track) ? track : null;
        target.append(
          this.subtitleRow(
            p.name,
            p.sub,
            track === this.activeSubtitle,
            () => {
              this.selectSubtitle(track);
              if (this.ui.context && !this.ui.context.hidden) this.paintContextMenu();
              if (this.ui.contextSubList) this.renderContextSubtitlePanel(this.ui.contextSubList);
            },
            removable,
            (t) => {
              this.removeSubtitle(t);
              if (ui && ui.contextSubList) {
                this.renderContextSubtitlePanel(ui.contextSubList);
              }
            },
          ),
        );
      });
    },

    paintContextSubtitlePanel() {
      const ui = this.ui;
      if (ui && ui.contextSubList) this.renderContextSubtitlePanel(ui.contextSubList);
    },

    onContextKey(e) {
      const items = Array.from(
        this.ui.context.querySelectorAll(".vpe-context-item"),
      );
      if (!items.length) return;
      const index = items.indexOf(document.activeElement);
      const focusAt = (i) => {
        e.preventDefault();
        e.stopPropagation();
        items[(i + items.length) % items.length].focus({
          preventScroll: true,
        });
      };

      switch (e.key) {
        case "ArrowDown":
          focusAt(index === -1 ? 0 : index + 1);
          return;
        case "ArrowUp":
          focusAt(index === -1 ? items.length - 1 : index - 1);
          return;
        case "Home":
          focusAt(0);
          return;
        case "End":
          focusAt(items.length - 1);
          return;
        case "Escape":
          e.preventDefault();
          e.stopPropagation();
          this.closeContextMenu(true);
          return;
        default:
          return;
      }
    },

  });
})();
