(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    start() {
      const v = this.v;

      // Audio stays at its original pitch when the rate is slowed down.
      if ("preservesPitch" in v) v.preservesPitch = true;
      if ("webkitPreservesPitch" in v) v.webkitPreservesPitch = true;

      this.applyVolumeFromSettings();
      this.applySpeedFromSettings();
      this.applySeekStepsFromSettings();
      if (Number.isFinite(this.savedSpeed)) {
        try {
          this.v.playbackRate = clamp(this.savedSpeed, 0.1, 2);
        } catch {
          /* ignore */
        }
      }
      this.applySubtitleStyle();
      this.bindSubtitleTracks();
      this.paintAll();
      this.bind();
      this.bindDragDrop();
      this.bindSubtitleSync();
      this.bindSubtitleQuick();
      this.bindCueList();
      this.bindScreenshot();
      this.bindABLoop();
      this.bindLoop();
      this.bindPinned();
      this.bindGearSettings();
      this.startSaveTimer();

      // The popup can change the word-lookup template while this tab is open;
      // re-render the current cue with the new template instead of waiting for
      // the next cue boundary.
      if (
        chrome &&
        chrome.storage &&
        chrome.storage.onChanged &&
        typeof chrome.storage.onChanged.addListener === "function"
      ) {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area !== "local" || !changes || !changes["vpe:settings"]) return;
          const next = changes["vpe:settings"].newValue || {};
          const nextTemplate = String(next.wordLookupUrl || "");
          if (nextTemplate !== this.wordLookupUrl) {
            this.wordLookupUrl = nextTemplate;
            this.subCueKey = null;
            this.updateSubtitleText();
          }
          const nextCueTemplate = String(next.cueLookupUrl || "");
          if (nextCueTemplate !== this.cueLookupUrl) {
            this.cueLookupUrl = nextCueTemplate;
            this.subCueKey = null;
            this.updateSubtitleText();
            if (this.ui.cueListPanel && !this.ui.cueListPanel.hidden) {
              this.renderCueList();
            }
          }
          if (Object.prototype.hasOwnProperty.call(next, "subtitleDelay")) {
            this.subtitleDelay = Number(next.subtitleDelay) || 0;
            this.paintSubtitleSync();
            this.subCueKey = null;
            this.updateSubtitleText();
          }
          this.settings = Object.assign({}, this.settings || {}, next);
          if (
            Object.prototype.hasOwnProperty.call(next, "seekStep") ||
            Object.prototype.hasOwnProperty.call(next, "skipStep")
          ) {
            this.applySeekStepsFromSettings();
          }
          if (Object.prototype.hasOwnProperty.call(next, "timeDisplay")) {
            this.timeDisplay = String(next.timeDisplay || "elapsed-total");
            this.paintTime();
          }
          if (Object.prototype.hasOwnProperty.call(next, "pinned")) {
            this.pinned = !!next.pinned;
            this.paintPinned();
            this.paintChrome();
            this.scheduleIdleHide();
          }
          if (Object.prototype.hasOwnProperty.call(next, "cueListFontSize")) {
            this.cueListFontSize = Math.min(
              22,
              Math.max(10, Number(next.cueListFontSize) || 12),
            );
            this.applyCueListFontSize();
          }
          this.applySubtitleStyle();
        });
      }

      v.addEventListener(
        "loadedmetadata",
        () => {
          this.restore();
          this.bindAudioTracks();
          this.syncAudio(true);
          this.paintAll();
        },
        { once: true },
      );

      // If metadata already arrived before we wired up (cached file).
      if (v.readyState >= 1) {
        this.restore();
        this.bindAudioTracks();
        this.syncAudio(true);
        this.paintAll();
      }
    },

    startSaveTimer() {
      // "save every N seconds" while actually playing.
      setInterval(() => {
        if (!this.v.paused && !this.v.ended) this.persist();
      }, this.saveEveryMs);
    },

  });
})();
