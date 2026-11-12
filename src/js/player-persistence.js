(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- persistence ---------------- */

    persist() {
      const v = this.v;
      // A finished video always clears its record, even with saving switched
      // off, otherwise turning saving off would strand a stale position.
      if (v.ended) return this.forget();
      if (!this.savingEnabled()) return;

      const t = v.currentTime;
      if (!Number.isFinite(t) || t < 1) return; // nothing worth keeping yet

      const d = v.duration;
      store.set({
        [this.key]: {
          t: Math.round(t * 1000) / 1000,
          d:
            Number.isFinite(d) && d > 0 ? d : (this.saved && this.saved.d) || 0,
          name: this.fileName,
          size: this.size,
          url: ID.cleanUrl(PAGE_URL),
          at: Date.now(),
          speed: Math.round(v.playbackRate * 100) / 100,
          audio: this.audioLanguage || "",
          subDelay: this.subtitleDelay || 0,
        },
      });
    },

    forget() {
      this.saved = null;
      store.remove(this.key);
    },

    persistSettings() {
      const v = this.v;
      // Serialise the read-modify-write: a reload (new page context) can queue
      // several updates, and an earlier one must not clobber a later value.
      // Note the chain is kept on settingsChain, not on settings - assigning
      // this.settings would replace it with a pending promise.
      //
      // The catch is not optional. Once a link rejects, every later then() skips
      // its callback and just passes the rejection along, so a single failed
      // write (quota, for instance) would silently stop speed, volume and mute
      // from being saved for the rest of the page's life.
      this.settingsChain = this.settingsChain
        .then(async () => {
          const got = await store.get("vpe:settings");
          const s = Object.assign({}, got["vpe:settings"] || {});
          s.speed = Math.round(v.playbackRate * 100) / 100;
          s.volume = Math.round(v.volume * 100) / 100;
          s.muted = !!v.muted;
          // Position saving is toggled from the control bar and nothing else
          // writes it, so carry the in-memory value over. Without this the read
          // above would hand back a stale copy and quietly undo the toggle.
          s.savePositions = this.savePositions !== false;
          // Remembered audio language, like savePositions, is only written by
          // the control bar, so carry the in-memory value over the stale read.
          s.audioLanguage = this.audioLanguage || "";
          s.subtitleLanguage = this.subtitleLanguage || "";
          s.subtitleDelay = this.subtitleDelay || 0;
          s.seekStep = this.seekStep || 5;
          s.skipStep = this.skipStep || 10;
          s.timeDisplay = this.timeDisplay || "elapsed-total";
          s.pinned = !!this.pinned;
          s.cueListFontSize = this.cueListFontSize || 12;
          this.settings = s;
          await store.set({ "vpe:settings": s });
        })
        .catch(() => {
          /* keep the chain usable; the next write carries the current values */
        });
    },

  });
})();
