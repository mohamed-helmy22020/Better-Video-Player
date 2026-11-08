(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- resume ---------------- */

    shouldResume() {
      const rec = this.saved;
      if (!rec || !Number.isFinite(rec.t) || rec.t < MIN_RESUME_SEC)
        return null;

      const live = this.duration();
      const total = Number.isFinite(live) && live > 0 ? live : rec.d;
      if (Number.isFinite(total) && total > 0 && rec.t >= total - TAIL_SEC)
        return null; // already watched

      return rec.t;
    },

    restore() {
      const at = this.shouldResume();
      if (at == null) return;
      try {
        this.v.currentTime = at;
        this.showNote("Resumed at " + fmt(at));
      } catch {
        /* server without range support: stay at 0 */
      }
    },

  });
})();
