(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- settings ---------------- */

    applyVolumeFromSettings() {
      const s = this.settings || {};
      if (Number.isFinite(s.volume)) this.v.volume = clamp(s.volume, 0, 1);
      if (s.muted) this.v.muted = true;
    },

    applySpeedFromSettings() {
      const s = this.settings || {};
      const rate = Number(s.speed);
      this.v.playbackRate =
        Number.isFinite(rate) && rate >= 0.1 && rate <= 2 ? rate : 1;
    },
  });
})();
