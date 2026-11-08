(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- speed slider ---------------- */

    toggleSpeedPanel() {
      const open = this.ui.speedPanel.hidden;
      this.ui.speedPanel.hidden = !open;
      this.ui.btnSpeed.classList.toggle("vpe-on", open);
      if (open) {
        this.closeAudioPanel();
        this.closeSubtitlePanel();
        // The panel hangs off the speed button, so lift it by however far the
        // button sits below the top of the bar. That keeps it clear of the
        // seek bar instead of clipping its lower edge.
        const wrap = this.ui.speedWrap.getBoundingClientRect();
        const bar = this.ui.bar.getBoundingClientRect();
        this.ui.speedPanel.style.setProperty(
          "--vpe-speed-lift",
          Math.max(0, Math.round(wrap.top - bar.top)) + "px",
        );
        this.paintSpeed();
      }
      this.paintChrome();
      this.scheduleIdleHide();
    },

    closeSpeedPanel() {
      this.ui.speedPanel.hidden = true;
      this.ui.btnSpeed.classList.remove("vpe-on");
      this.paintChrome();
    },

  });
})();
