(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- playback ---------------- */

    duration() {
      const d = this.v.duration;
      return Number.isFinite(d) && d > 0 ? d : 0;
    },

    togglePlay() {
      const v = this.v;
      this.wake();
      if (v.paused || v.ended) {
        if (v.ended) this.seekTo(0);
        const L = this.abLoop;
        if (
          L &&
          L.enabled &&
          L.a != null &&
          L.b != null &&
          (v.currentTime < L.a || v.currentTime > L.b)
        ) {
          this.seekTo(L.a);
        }
        const p = v.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } else {
        v.pause();
      }
    },

    seekTo(t) {
      const L = this.abLoop;
      if (L && L.enabled && L.a != null && L.b != null) {
        if (t < L.a || t > L.b) t = L.a;
      }
      const d = this.duration();
      const target = d > 0 ? clamp(t, 0, d - 0.05) : Math.max(0, t);
      try {
        this.v.currentTime = target;
      } catch {
        /* ignore servers that cannot seek */
      }
      this.paintTime();
    },

    skip(delta) {
      this.seekTo(this.v.currentTime + delta);
      this.savePosition();
    },

    stepFrame(dir) {
      this.v.pause();
      this.seekTo(this.v.currentTime + dir * FRAME_STEP);
      this.savePosition();
    },

    jumpRatio(ratio) {
      const d = this.duration();
      if (d > 0) this.seekTo(d * ratio);
    },

    nudgeSpeed(dir) {
      const idx = SPEEDS.indexOf(Math.round(this.v.playbackRate * 100) / 100);
      const cur = idx === -1 ? SPEEDS.length - 1 : idx;
      const next = clamp(cur + dir, 0, SPEEDS.length - 1);
      if (next === cur) return;
      this.setSpeed(SPEEDS[next]);
    },

    /**
     * Volume by a (possibly fractional) number of wheel detents. Clearing the
     * mute first means scrolling up from a muted player brings the sound back
     * rather than staying silent at a non-zero volume.
     */
    nudgeVolume(notches) {
      const v = this.v;
      v.muted = false;
      const r = stepped(
        v.volume,
        this.volCarry,
        notches * VOLUME_WHEEL_STEP,
        0.01,
        0,
        1,
      );
      this.volCarry = r.carry;
      v.volume = r.value;
      // Painted even when the number did not move: clearing the mute above is
      // itself a visible change, and assigning the same volume raises no event.
      this.paintVolume();
      this.pushSettings();
    },

    toggleMute() {
      this.v.muted = !this.v.muted;
      this.paintVolume();
      this.pushSettings();
    },

    /**
     * True when the wheel event's pointer is over `el`, treating the vertical
     * span as the full button row rather than the element's own box. Needed
     * because the volume slider is a 4px strip: the horizontal position is what
     * identifies it, and the row height is what makes it reachable.
     *
     * `padX` covers the gap the layout puts around a control, so the target
     * does not start and stop abruptly in mid-air.
     */
    pointerOverControl(e, el) {
      const r = el.getBoundingClientRect();
      if (!r.width) return false; // a control hidden at this window size
      const row = this.ui.row.getBoundingClientRect();
      return (
        e.clientX >= r.left - 8 &&
        e.clientX <= r.right + 8 &&
        e.clientY >= row.top &&
        e.clientY <= row.bottom
      );
    },

    /** Speed by a (possibly fractional) number of wheel detents. */
    nudgeSpeedBy(notches) {
      const cur = this.v.playbackRate;
      const r = stepped(
        cur,
        this.rateCarry,
        notches * SPEED_WHEEL_STEP,
        0.1,
        SPEEDS[0],
        SPEEDS[SPEEDS.length - 1],
      );
      this.rateCarry = r.carry;
      if (r.value === cur) return;
      // Set directly rather than through setSpeed, which clears the carry.
      this.v.playbackRate = r.value;
      this.paintSpeed();
      this.pushSettings();
    },

    setSpeed(value) {
      // The rate is now exact, so any half-finished wheel movement is stale.
      this.rateCarry = 0;
      this.v.playbackRate = clamp(
        Math.round(value * 10) / 10,
        SPEEDS[0],
        SPEEDS[SPEEDS.length - 1],
      );
      this.paintSpeed();
      this.pushSettings();
    },

    async togglePip() {
      try {
        if (document.pictureInPictureElement)
          await document.exitPictureInPicture();
        else await this.v.requestPictureInPicture();
      } catch {
        /* denied or unsupported for this file */
      }
    },

    toggleFullscreen() {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else this.ui.stage.requestFullscreen().catch(() => {});
    },

  });
})();
