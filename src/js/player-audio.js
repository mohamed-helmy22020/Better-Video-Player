(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- audio tracks ---------------- */

    /**
     * The browser's track list, or an empty array when it has none. Chromium
     * only exposes audioTracks behind the experimental web-platform flag;
     * Safari exposes it normally, and Firefox has its own pref. There is no
     * standard way to enumerate tracks otherwise, so the picker simply stays
     * hidden rather than pretending the file has one track.
     */
    audioTracks() {
      try {
        const list = this.v.audioTracks;
        return list && list.length ? Array.from(list) : [];
      } catch {
        return [];
      }
    },

    /** Listen once for tracks arriving/leaving after the element is created. */
    bindAudioTracks() {
      if (this.audioBound) return;
      let list = null;
      try {
        list = this.v.audioTracks;
      } catch {
        return;
      }
      if (!list) return;
      this.audioBound = true;

      // The same live AudioTrackList is handed out every time, so a single
      // set of listeners covers addtrack, removetrack and enabled changes.
      list.addEventListener("addtrack", () => this.syncAudio(false));
      list.addEventListener("removetrack", () => this.syncAudio(false));
      list.addEventListener("change", () => this.paintAudio());
      this.syncAudio(false);
    },

    /**
     * Refresh the picker, optionally applying the remembered language once the
     * track list is complete. Called from metadata (the point where all tracks
     * are known) and whenever the list changes.
     */
    syncAudio(applyPreference) {
      const tracks = this.audioTracks();
      if (applyPreference && !this.audioPrefApplied) {
        this.audioPrefApplied = true;
        this.applyAudioPreference(tracks);
      }
      this.paintAudio(tracks);
    },

    /** Select the remembered language when the file has it; otherwise default. */
    applyAudioPreference(tracks) {
      if (tracks.length === 0) return;
      const wanted = this.audioLanguage;
      const match = wanted
        ? tracks.findIndex(
            (t) => String(t.language || "").toLowerCase() === wanted,
          )
        : -1;
      if (match !== -1) {
        this.enableAudioTrack(tracks, match);
        return;
      }
      // Keep whatever the browser chose. Only a file with no enabled track
      // needs a nudge, or it would be silent.
      if (!tracks.some((t) => t.enabled)) this.enableAudioTrack(tracks, 0);
    },

    /**
     * Exactly one enabled track. Disabling the others first avoids a brief
     * moment of two soundtracks playing over each other. Index-based because
     * the track wrappers are not guaranteed to stay identical across reads of
     * the live list. Each assignment is guarded because a track object can go
     * stale if the list changes under us.
     */
    enableAudioTrack(tracks, index) {
      tracks.forEach((t, i) => {
        if (i === index) return;
        try {
          t.enabled = false;
        } catch {
          /* stale track */
        }
      });
      try {
        tracks[index].enabled = true;
      } catch {
        /* stale track */
      }
    },

    /** Human name and optional secondary label for one track. */
    audioTrackParts(track, index) {
      const lang = languageName(track && track.language);
      const label = String((track && track.label) || "").trim();
      // "SoundHandler" is Chrome's handler name, not a description of the
      // soundtrack; never show it as if it were one.
      const junk =
        !label ||
        /^(soundhandler|sound handler|audio|sound|track|main|default|\d+)$/i.test(
          label,
        );
      return {
        name: lang || (!junk ? label : "Track " + (index + 1)),
        sub:
          lang && !junk && label.toLowerCase() !== lang.toLowerCase()
            ? label
            : "",
      };
    },

    paintAudio(tracks = this.audioTracks()) {
      const multi = tracks.length > 1;
      this.ui.audioWrap.hidden = !multi;
      if (!multi) {
        this.closeAudioPanel();
        this.paintContextMenu();
        return;
      }

      const currentIndex = Math.max(
        0,
        tracks.findIndex((t) => t.enabled),
      );
      const current = tracks[currentIndex];
      const title = this.audioTrackParts(current, currentIndex).name;
      this.ui.btnAudio.title = "Audio track: " + title;

      this.ui.audioList.textContent = "";
      tracks.forEach((track, i) => {
        const parts = this.audioTrackParts(track, i);
        const active = i === currentIndex;
        const item = el(
          "button",
          "vpe-audio-item" + (active ? " vpe-active" : ""),
        );
        item.type = "button";
        item.setAttribute("role", "menuitemradio");
        item.setAttribute("aria-checked", active ? "true" : "false");
        item.title = parts.name;

        const check = el("span", "vpe-audio-check", "&#10003;");
        const name = el("span", "vpe-audio-name");
        name.textContent = parts.name;
        if (parts.sub) {
          const sub = el("span", "vpe-audio-sub");
          sub.textContent = parts.sub;
          name.append(sub);
        }
        item.append(check, name);
        item.addEventListener("click", (e) => {
          e.stopPropagation();
          this.selectAudioTrack(i);
        });
        this.ui.audioList.append(item);
      });
      this.paintContextMenu();
    },

    toggleAudioPanel() {
      const tracks = this.audioTracks();
      if (tracks.length < 2) return;
      const open = this.ui.audioPanel.hidden;
      this.ui.audioPanel.hidden = !open;
      this.ui.btnAudio.classList.toggle("vpe-on", open);
      this.ui.btnAudio.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        this.closeSpeedPanel();
        this.closeSubtitlePanel();
        // The panel sits above the whole bar, clear of the seek strip, exactly
        // like the speed panel.
        const wrap = this.ui.audioWrap.getBoundingClientRect();
        const bar = this.ui.bar.getBoundingClientRect();
        this.ui.audioPanel.style.setProperty(
          "--vpe-audio-lift",
          Math.max(0, Math.round(wrap.top - bar.top)) + "px",
        );
        this.paintAudio(tracks);
      }
      this.paintChrome();
      this.scheduleIdleHide();
    },

    closeAudioPanel() {
      if (this.ui.audioPanel.hidden) return;
      this.ui.audioPanel.hidden = true;
      this.ui.btnAudio.classList.remove("vpe-on");
      this.ui.btnAudio.setAttribute("aria-expanded", "false");
      this.paintChrome();
    },

    selectAudioTrack(index) {
      const tracks = this.audioTracks();
      const track = tracks[index];
      if (!track) return;
      this.audioPrefApplied = true;
      this.enableAudioTrack(tracks, index);
      // Remember a real language tag, not the per-file track id. A video with
      // "eng"/"spa" tracks then reopens in the language last chosen, which is
      // the useful half of the choice; a file without tags keeps its default.
      this.audioLanguage = String(track.language || "").toLowerCase();
      this.paintAudio(tracks);
      this.closeAudioPanel();
      this.pushSettings();
      this.savePosition();
      this.showNote("Audio: " + this.audioTrackParts(track, index).name);
    },

    cycleAudio() {
      const tracks = this.audioTracks();
      if (tracks.length < 2) return false;
      const cur = tracks.findIndex((t) => t.enabled);
      const next = (cur + 1) % tracks.length;
      this.selectAudioTrack(next);
      return true;
    },

  });
})();
