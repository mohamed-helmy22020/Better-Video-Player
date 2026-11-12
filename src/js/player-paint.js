(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- painting ---------------- */

    paintAll() {
      this.paintTime();
      this.paintBuffered();
      this.paintPlayState();
      this.paintVolume();
      this.paintSpeed();
      this.paintSave();
      this.paintLoop();
      this.paintABLoop();
      this.syncAudio(false);
      this.syncSubtitles();
      // Re-measured here as well as on resize: the strips are cached, and this
      // is where the layout has just settled after the UI was built.
      this.measureZone();
      this.paintChrome();
    },

    paintTime() {
      const d = this.duration();
      const t = this.v.currentTime;
      let text;
      if (this.timeDisplay === "remaining") {
        text = "-" + fmt(Math.max(0, d - t));
      } else if (this.timeDisplay === "total") {
        text = fmt(d > 0 ? d : 0);
      } else {
        text = fmt(t) + " / " + (d > 0 ? fmt(d) : "--:--");
      }
      this.ui.time.textContent = text;
      this.ui.seek.setAttribute("aria-valuemin", "0");
      this.ui.seek.setAttribute("aria-valuemax", String(Math.round(d)));
      this.ui.seek.setAttribute("aria-valuenow", String(Math.round(t)));
      this.ui.seek.setAttribute("aria-valuetext", fmt(t));

      if (this.dragging) return;
      const pct = d > 0 ? clamp((t / d) * 100, 0, 100) : 0;
      this.ui.played.style.width = pct + "%";
      this.ui.knob.style.left = pct + "%";
    },

    timeFromX(clientX) {
      const r = this.ui.seek.getBoundingClientRect();
      const ratio = clamp((clientX - r.left) / Math.max(1, r.width), 0, 1);
      return ratio * this.duration();
    },

    /**
     * Hover feedback. With `commit` false nothing about the playhead moves:
     * the progress bar, knob and time readout stay on the real position and
     * only the floating preview follows the cursor. `commit` is true while
     * dragging, where the bar has to track the pointer.
     */
    paintSeek(clientX, commit) {
      const d = this.duration();
      if (d <= 0) return;
      const t = this.timeFromX(clientX);
      const pct = (t / d) * 100;

      if (commit) {
        this.ui.played.style.width = pct + "%";
        this.ui.knob.style.left = pct + "%";
      }
      this.showPreview(clientX, t);
    },

    showPreview(clientX, t) {
      const box = this.ui.preview;
      box.classList.add("vpe-visible");
      this.ui.previewTime.textContent = fmt(t);
      this.previewT = t;

      // Keep the box inside the stage, and park it just above the seek bar.
      const stageRect = this.ui.stage.getBoundingClientRect();
      const seekRect = this.ui.seek.getBoundingClientRect();
      const halfWidth = box.offsetWidth / 2 || THUMB_W / 2 + 4;
      const x = clamp(
        clientX - stageRect.left,
        halfWidth + 4,
        stageRect.width - halfWidth - 4,
      );
      box.style.left = x + "px";
      box.style.bottom =
        Math.max(8, stageRect.bottom - seekRect.top + 6) + "px";

      this.requestThumb(t);
    },

    hidePreview() {
      this.ui.preview.classList.remove("vpe-visible");
      this.clearThumb();
    },

    /* ---------------- hover thumbnails ---------------- */

    /**
     * Preview frames are decoded by a hidden second <video> on the same src, so
     * the visible element keeps playing undisturbed.
     *
     * Two things keep this cheap. The grab waits for the pointer to settle, so
     * sweeping across the bar does not fire one per step. And a position the
     * browser has not buffered yet is only fetched up to a fixed budget, so
     * scrubbing a huge file can never turn into downloading all of it - the
     * browser range-requests just the chunk around that timestamp.
     */
    paintBuffered() {
      const d = this.duration();
      const ranges = this.v.buffered;
      if (d <= 0 || !ranges || ranges.length === 0) {
        this.ui.buffered.innerHTML = "";
        return;
      }
      const parts = [];
      for (let i = 0; i < ranges.length; i++) {
        const s = ranges.start(i);
        const e = ranges.end(i);
        if (!(e > s)) continue;
        parts.push(
          `<i style="left:${((s / d) * 100).toFixed(3)}%;width:${(((e - s) / d) * 100).toFixed(3)}%"></i>`,
        );
      }
      this.ui.buffered.innerHTML = parts.join("");
    },

    paintPlayState() {
      const playing = !this.v.paused && !this.v.ended;
      this.ui.btnPlay.innerHTML = svg(playing ? ICON.pause : ICON.play);
      this.ui.center.innerHTML = svg(playing ? ICON.pause : ICON.play);
      this.ui.stage.classList.toggle("vpe-playing", playing);
      this.ui.center.hidden = playing;
      this.scheduleIdleHide();
      this.paintContextMenu();
    },

    paintVolume() {
      const v = this.v;
      const muted = v.muted || v.volume === 0;
      this.ui.btnMute.innerHTML = svg(
        muted ? ICON.volMute : v.volume > 0.5 ? ICON.volMax : ICON.volLow,
      );
      if (document.activeElement !== this.ui.volume)
        this.ui.volume.value = String(muted ? 0 : v.volume);
      this.ui.volume.classList.toggle("vpe-off", muted);
      this.paintContextMenu();
    },

    paintSpeed() {
      const rate = Math.round(this.v.playbackRate * 100) / 100;
      const tenths = clamp(Math.round(rate * 10), 1, SPEEDS.length);
      this.ui.btnSpeed.textContent = rate.toFixed(1) + "x";
      this.ui.btnSpeed.classList.toggle("vpe-off", tenths !== 10);
      this.ui.speedVal.textContent = rate.toFixed(1) + "x";
      // Paint the filled part of the track up to the current rate.
      this.ui.speedSlider.style.setProperty(
        "--vpe-fill",
        ((tenths - 1) / (SPEEDS.length - 1)) * 100 + "%",
      );
      // Keep the slider in step with the rate however it was changed, but never
      // fight the pointer while it is being dragged.
      if (document.activeElement !== this.ui.speedSlider) {
        this.ui.speedSlider.value = String(tenths);
      }
      this.paintContextMenu();
    },

    paintSave() {
      const on = this.savingEnabled();
      this.ui.btnSave.innerHTML = svg(on ? ICON.saveOn : ICON.saveOff);
      this.ui.btnSave.classList.toggle("vpe-off", !on);
      this.ui.btnSave.title = on
        ? "Saving position: on  (S)"
        : "Saving position: off  (S)";
      this.ui.btnSave.setAttribute("aria-pressed", on ? "true" : "false");
      this.paintContextMenu();
    },

    showNote(text) {
      const note = this.ui.note;
      note.textContent = text;
      note.hidden = false;
      note.classList.add("vpe-visible");
      clearTimeout(this.noteTimer);
      this.noteTimer = setTimeout(() => {
        note.classList.remove("vpe-visible");
        setTimeout(() => {
          note.hidden = true;
        }, 400);
      }, 2400);
    },

  });
})();
