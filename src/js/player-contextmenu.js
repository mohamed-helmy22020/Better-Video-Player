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

    closeContextMenu(restoreFocus = false) {
      if (this.ui.context.hidden) return;
      this.ui.context.hidden = true;
      this.ui.context.textContent = "";
      this.contextSubtitleOpen = false;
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
      if (this.contextSubtitleOpen) {
        // Inline submenu mirroring the bar's subtitle panel.
        const back = el("button", "vpe-context-item");
        back.type = "button";
        back.setAttribute("role", "menuitem");
        const backIcon = el("span", "vpe-context-icon");
        backIcon.textContent = "\u2190";
        const backBody = el("span", "vpe-context-body");
        const backLabel = el("span", "vpe-context-label");
        backLabel.textContent = "Back";
        backBody.append(backLabel);
        back.append(backIcon, backBody, el("span", "vpe-context-hint"));
        back.addEventListener("click", (e) => {
          e.stopPropagation();
          this.contextSubtitleOpen = false;
          this.paintContextMenu();
        });
        menu.append(back);

        const offItem = this.contextSubtitleRow("Off", "", !this.activeSubtitle, () => {
          this.contextSubtitleOpen = false;
          this.selectSubtitle(null);
          this.closeContextMenu();
        }, null);
        menu.append(offItem);

        subTracks.forEach((track, i) => {
          const p = this.subtitleParts(track, i);
          const removable = this.externalSubs.has(track) ? track : null;
          const row = this.contextSubtitleRow(
            p.name,
            p.sub,
            track === this.activeSubtitle,
            () => {
              this.contextSubtitleOpen = false;
              this.selectSubtitle(track);
              this.closeContextMenu();
            },
            removable,
          );
          menu.append(row);
        });

        const addRow = el("button", "vpe-context-item");
        addRow.type = "button";
        addRow.setAttribute("role", "menuitem");
        const addIcon = el("span", "vpe-context-icon");
        addIcon.textContent = "+";
        const addBody = el("span", "vpe-context-body");
        const addLabel = el("span", "vpe-context-label");
        addLabel.textContent = "Add subtitle file\u2026";
        addBody.append(addLabel);
        addRow.append(addIcon, addBody, el("span", "vpe-context-hint"));
        addRow.addEventListener("click", (e) => {
          e.stopPropagation();
          this.contextSubtitleOpen = false;
          this.closeContextMenu();
          if (ui.subFile) ui.subFile.click();
        });
        menu.append(addRow);
      } else {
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
          this.contextSubtitleOpen = true;
          this.paintContextMenu();
        });
        menu.append(subItem);
      }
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
