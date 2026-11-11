(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- keyboard ---------------- */

    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      // While the context menu has focus it owns the plain keys: the menu's
      // own handler deals with arrows, Home/End and Escape, and Space/Enter
      // must reach the focused row as a normal button activation.
      if (
        this.ui.context.hidden === false &&
        t instanceof Node &&
        this.ui.context.contains(t)
      )
        return;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable)
      )
        return;
      // Focused controls keep their native key handling (arrows on the sliders).
      if (
        t === this.ui.volume ||
        t === this.ui.seek ||
        t === this.ui.speedSlider
      )
        return;

      const handled = () => {
        e.preventDefault();
        e.stopPropagation();
        this.wake();
      };

      // The character the layout produced goes first: when it prints the letter,
      // that is the key the user is reading.
      if (this.runShortcut(e.key, handled)) return;
      // Failing that, only a layout writing in another script - Cyrillic,
      // Greek, Arabic - leaves the physical position as anything to go on.
      // Deliberately not a fallback for every unmatched ASCII key: that would
      // turn Shift+1 ("!") into a jump to 10% of the video.
      if (/[^\x00-\x7F]/.test(e.key || ""))
        this.runShortcut(keyFromCode(e), handled);
    },

    /** Runs one shortcut key. Returns whether it was claimed. */
    runShortcut(k, handled) {
      const v = this.v;

      switch (k) {
        case " ":
        case "Spacebar":
        case "k":
        case "K":
          this.togglePlay();
          return handled();
        case "j":
        case "J":
          this.skip(-this.skipStep);
          return handled();
        case "l":
        case "L":
          this.skip(this.skipStep);
          return handled();
        case "i":
        case "I":
          this.setABPoint("a");
          return handled();
        case "o":
        case "O":
          this.setABPoint("b");
          return handled();
        case "r":
        case "R":
          this.toggleABLoop();
          return handled();
        case "x":
        case "X":
          this.clearABLoop();
          return handled();
        case "[":
          this.adjustSubtitleSync(-0.1);
          return handled();
        case "]":
          this.adjustSubtitleSync(0.1);
          return handled();
        case "ArrowLeft":
          this.skip(-this.seekStep);
          return handled();
        case "ArrowRight":
          this.skip(this.seekStep);
          return handled();
        case "ArrowUp": {
          v.muted = false;
          v.volume = clamp(v.volume + 0.05, 0, 1);
          this.paintVolume();
          return handled();
        }
        case "ArrowDown": {
          v.muted = false;
          v.volume = clamp(v.volume - 0.05, 0, 1);
          this.paintVolume();
          return handled();
        }
        case "m":
        case "M":
          v.muted = !v.muted;
          this.paintVolume();
          return handled();
        case "a":
        case "A":
          // Claim A only when there is something to switch; otherwise leave it
          // alone rather than swallowing a key the page might use.
          return this.cycleAudio() ? handled() : false;
        case "c":
        case "C":
          this.toggleSubtitlePanel();
          return handled();
        case "f":
        case "F":
          this.toggleFullscreen();
          return handled();
        case "p":
        case "P":
          this.togglePip();
          return handled();
        case "<":
          this.nudgeSpeed(-1);
          return handled();
        case ">":
          this.nudgeSpeed(1);
          return handled();
        case ",":
          this.stepFrame(-1);
          return handled();
        case ".":
          this.stepFrame(1);
          return handled();
        case "Home":
          this.seekTo(0);
          this.savePosition();
          return handled();
        case "End":
          if (this.duration() > 0) this.seekTo(this.duration() - 0.1);
          return handled();
        case "?":
        case "/":
          this.toggleKeys();
          return handled();
        case "s":
        case "S":
          this.toggleSaving();
          return handled();
        case "ContextMenu":
          this.openContextMenu();
          return handled();
        case "Escape":
          if (this.ui.context.hidden === false) {
            this.closeContextMenu(true);
            return handled();
          }
          if (!this.ui.speedPanel.hidden) {
            this.closeSpeedPanel();
            return handled();
          }
          if (!this.ui.audioPanel.hidden) {
            this.closeAudioPanel();
            return handled();
          }
          if (!this.ui.subPanel.hidden) {
            this.closeSubtitlePanel();
            return handled();
          }
          if (!this.ui.keys.hidden) {
            this.toggleKeys();
            return handled();
          }
          return false; // leave Escape to the browser (exits fullscreen)
        default:
          if (/^[0-9]$/.test(k)) {
            this.jumpRatio(Number(k) / 10);
            this.savePosition();
            return handled();
          }
      }
      return false;
    },

  });
})();
