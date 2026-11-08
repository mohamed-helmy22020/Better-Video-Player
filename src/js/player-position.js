(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- position saving ---------------- */

    savingEnabled() {
      return this.savePositions !== false;
    },

    toggleSaving() {
      this.savePositions = !this.savingEnabled();
      this.paintSave();
      this.persistSettings();
      this.showNote(
        this.savePositions ? "Position saving on" : "Position saving off",
      );
    },

    toggleKeys() {
      const open = this.ui.keys.hidden;
      this.ui.keys.hidden = !open;
      this.ui.btnKeys.classList.toggle("vpe-on", open);
      this.paintChrome();
      this.scheduleIdleHide();
    },

  });
})();
