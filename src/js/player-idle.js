(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- idle ---------------- */

    /**
     * How far the tucked slide has carried the bar right now. The rects below
     * include it, so they have to have it taken back out or every measurement
     * depends on where the slide happens to be in its animation.
     */
    barShift() {
      const t = getComputedStyle(this.ui.bar).transform;
      return t && t !== "none" ? new DOMMatrixReadOnly(t).m42 : 0;
    },

    /** Cache the two strips the pointer is tested against. */
    measureZone() {
      // The slide only ever translates downwards, so taking it back out leaves
      // the laid-out position no matter where the animation had got to.
      const shift = this.barShift();
      const bar = this.ui.bar.getBoundingClientRect();
      const seek = this.ui.seek.getBoundingClientRect();
      this.zoneTop = Math.max(0, Math.round(bar.top - shift) - ZONE_MARGIN);
      this.seekTop = seek.top - shift;
      this.seekBottom = seek.bottom - shift;
    },

    setPointerNearControls(near) {
      if (this.pointerNear === near) return;
      this.pointerNear = near;
      this.paintChrome();
      // While tucked the bar is pointer-events: none, so the seek bar never saw
      // the pointer arrive and the first hover after it appeared produced no
      // preview. Re-apply that hover here.
      if (near) this.resumeSeekHover();
      else this.hidePreview();
    },

    /** Put back the seek hover that the untouchable bar could not receive. */
    resumeSeekHover() {
      const p = this.lastPointer;
      if (!p || this.dragging || this.duration() <= 0) return;
      if (p.y < this.seekTop || p.y > this.seekBottom) return;
      this.showPreview(p.x, this.timeFromX(p.x));
    },

    /**
     * The controls are shown only while the pointer is down by the bar, so
     * moving the mouse across the picture leaves the screen clear. Dragging the
     * seek bar, the speed slider and the shortcut list all need them to stay
     * put regardless of where the pointer has wandered to.
     */
    paintChrome() {
      if (this.pinned) this.ui.stage.classList.remove("vpe-idle");
      const show =
        this.pinned ||
        this.pointerNear ||
        this.dragging ||
        this.ui.speedPanel.hidden === false ||
        this.ui.audioPanel.hidden === false ||
        this.ui.subPanel.hidden === false ||
        (this.ui.subQuickPanel && !this.ui.subQuickPanel.hidden) ||
        (this.ui.cueListPanel && !this.ui.cueListPanel.hidden) ||
        (this.ui.abPanel && this.ui.abPanel.hidden === false) ||
        (this.ui.gearPanel && this.ui.gearPanel.hidden === false) ||
        (this.ui.contextSubPanel && !this.ui.contextSubPanel.hidden) ||
        (this.ui.speedPanel && this.ui.speedPanel.hidden === false) ||
        this.ui.keys.hidden === false ||
        this.ui.context.hidden === false;
      this.ui.stage.classList.toggle("vpe-tucked", !show);
    },

    wake() {
      this.ui.stage.classList.remove("vpe-idle");
      this.scheduleIdleHide();
    },

    scheduleIdleHide() {
      clearTimeout(this.idleTimer);
      if (this.pinned) return;
      this.idleTimer = setTimeout(() => {
        if (this.v.paused || this.v.ended) return; // always show while paused
        if (this.ui.speedPanel.hidden === false) return;
        if (this.ui.audioPanel.hidden === false) return;
        if (this.ui.subPanel.hidden === false) return;
        if (this.ui.subQuickPanel && !this.ui.subQuickPanel.hidden) return;
        if (this.ui.cueListPanel && !this.ui.cueListPanel.hidden) return;
        if (this.ui.abPanel && this.ui.abPanel.hidden === false) return;
        if (this.ui.gearPanel && this.ui.gearPanel.hidden === false) return;
        if (this.ui.contextSubPanel && !this.ui.contextSubPanel.hidden) return;
        if (this.ui.speedPanel && this.ui.speedPanel.hidden === false) return;
        if (this.ui.keys.hidden === false) return;
        if (this.ui.context.hidden === false) return;
        this.ui.stage.classList.add("vpe-idle");
      }, IDLE_HIDE_MS);
    },

  });
})();
