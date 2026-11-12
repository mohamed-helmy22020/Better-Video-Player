(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID, PAGE_URL, SPEEDS, MIN_RESUME_SEC, TAIL_SEC, SEEK_STEP, SKIP_STEP, FRAME_STEP, VOLUME_WHEEL_STEP, SPEED_WHEEL_STEP, THUMB_W, THUMB_H, IDLE_HIDE_MS, ZONE_MARGIN, THUMB_SETTLE_MS, THUMB_FETCH_BUDGET, THUMB_CACHE_MAX, ICON, clamp, detents, PUNCT_BY_CODE, keyFromCode, stepped, store, ask, svg, el, fmt, languageName, langNames, decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt, CUE_TAGS, WORD_PLACEHOLDER, wordLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment, debounce, waitForVideo, buildUI } = VPE;
  Object.assign(Player.prototype, {
    /* ---------------- subtitles ---------------- */

    /**
     * The text tracks the browser is willing to expose. The TextTrack API is
     * standard, so this list exists without a flag, but the browser's demuxer
     * still decides whether an in-band track is visible at all. In particular
     * Chromium does not enumerate mov_text subtitles in MP4; external files do
     * not depend on demuxer support at all.
     */
    subtitleTracks() {
      try {
        const list = this.v.textTracks;
        if (!list) return [];
        return Array.from(list).filter(
          (t) => t.kind === "subtitles" || t.kind === "captions",
        );
      } catch {
        return [];
      }
    },

    /** Track additions and removals, including external files and late in-band tracks. */
    bindSubtitleTracks() {
      if (this.subtitlesBound) return;
      let list = null;
      try {
        list = this.v.textTracks;
      } catch {
        return;
      }
      if (!list) return;
      this.subtitlesBound = true;
      list.addEventListener("addtrack", () => this.syncSubtitles());
      list.addEventListener("removetrack", () => this.syncSubtitles());
      this.syncSubtitles();
    },

    /**
     * Reconcile the track list with the remembered preference. The preference
     * is re-applied until the user picks something on this page: in-band tracks
     * can arrive after metadata, and a one-shot application would miss them.
     */
    syncSubtitles() {
      const tracks = this.subtitleTracks();
      if (this.activeSubtitle && !tracks.includes(this.activeSubtitle)) {
        this.activeSubtitle.removeEventListener(
          "cuechange",
          this.subCueHandler,
        );
        this.activeSubtitle = null;
        this.updateSubtitleText();
      }
      if (!this.subtitleTouched) this.applySubtitlePreference(tracks);
      this.paintSubtitles(tracks);
    },

    applySubtitlePreference(tracks) {
      const wanted = this.subtitleLanguage;
      let chosen = wanted
        ? tracks.find((t) => String(t.language || "").toLowerCase() === wanted)
        : null;
      if (
        !chosen &&
        this.activeSubtitle &&
        tracks.includes(this.activeSubtitle)
      ) {
        chosen = this.activeSubtitle;
      }
      // Respect a track the file itself marked as default. The browser has
      // already put it in "showing" mode, which is the signal for that.
      if (!chosen) chosen = tracks.find((t) => t.mode === "showing") || null;
      if (chosen) this.activateSubtitle(chosen);
      else this.deactivateSubtitles();
    },

    /**
     * Use "hidden", not "showing": hidden loads the cues and updates
     * activeCues, while suppressing the browser's own caption layer. The
     * player's own layer can be styled and moved out of the bar's way.
     */
    activateSubtitle(track) {
      const tracks = this.subtitleTracks();
      for (const t of tracks) {
        try {
          t.mode = t === track ? "hidden" : "disabled";
        } catch {
          /* stale track */
        }
      }
      if (this.activeSubtitle !== track) {
        if (this.activeSubtitle)
          this.activeSubtitle.removeEventListener(
            "cuechange",
            this.subCueHandler,
          );
        this.activeSubtitle = track;
        track.addEventListener("cuechange", this.subCueHandler);
      }
      // The cue set belongs to the previous track, so the cached key is stale.
      this.subCueKey = null;
      this.paintSubtitles(tracks);
      this.updateSubtitleText();
      if (this.ui.cueListPanel && !this.ui.cueListPanel.hidden && typeof this.renderCueList === "function") {
        this.renderCueList();
      }
    },

    deactivateSubtitles() {
      const tracks = this.subtitleTracks();
      for (const t of tracks) {
        try {
          t.mode = "disabled";
        } catch {
          /* stale track */
        }
      }
      if (this.activeSubtitle) {
        this.activeSubtitle.removeEventListener(
          "cuechange",
          this.subCueHandler,
        );
        this.activeSubtitle = null;
      }
      this.subCueKey = null;
      this.updateSubtitleText();
      this.paintSubtitles(tracks);
      if (this.ui.cueListPanel && !this.ui.cueListPanel.hidden && typeof this.renderCueList === "function") {
        this.renderCueList();
      }
    },

    /** Human name and optional secondary label for one subtitle track. */
    subtitleParts(track, index) {
      const lang = languageName(track && track.language);
      const label = String((track && track.label) || "").trim();
      if (this.externalSubs.has(track)) {
        return { name: label || "Added subtitle", sub: lang };
      }
      // "SoundHandler" and similar are handler names, not descriptions.
      const junk =
        !label ||
        /^(soundhandler|sound handler|audio|sound|track|main|default|subtitles?|captions?|\d+)$/i.test(
          label,
        );
      return {
        name: lang || (!junk ? label : "Subtitle " + (index + 1)),
        sub:
          lang && !junk && label.toLowerCase() !== lang.toLowerCase()
            ? label
            : "",
      };
    },

    paintSubtitles(tracks = this.subtitleTracks()) {
      if (this.activeSubtitle && !tracks.includes(this.activeSubtitle)) {
        this.activeSubtitle.removeEventListener(
          "cuechange",
          this.subCueHandler,
        );
        this.activeSubtitle = null;
        this.updateSubtitleText();
      }
      const active = this.activeSubtitle;
      const parts = active
        ? this.subtitleParts(active, tracks.indexOf(active))
        : null;

      this.ui.btnSub.classList.toggle("vpe-off", !active);
      this.ui.btnSub.title = active
        ? "Subtitles: " + parts.name + "  (C)"
        : "Subtitles: off  (C)";
      this.ui.btnSub.setAttribute("aria-pressed", active ? "true" : "false");

      this.ui.subList.textContent = "";
      this.ui.subList.append(
        this.subtitleRow(
          "Off",
          "",
          !active,
          () => this.selectSubtitle(null),
          null,
        ),
      );
      tracks.forEach((track, i) => {
        const p = this.subtitleParts(track, i);
        const removable = this.externalSubs.has(track) ? track : null;
        this.ui.subList.append(
          this.subtitleRow(
            p.name,
            p.sub,
            track === active,
            () => this.selectSubtitle(track),
            removable,
          ),
        );
      });
      this.paintContextMenu();
    },

    subtitleRow(name, sub, active, onSelect, removable, onRemove) {
      const row = el("div", "vpe-sub-row");
      row.setAttribute("role", "none");

      const item = el("button", "vpe-sub-item" + (active ? " vpe-active" : ""));
      item.type = "button";
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", active ? "true" : "false");
      item.title = name;

      const check = el("span", "vpe-sub-check", "&#10003;");
      const text = el("span", "vpe-sub-name");
      text.textContent = name;
      if (sub) {
        const secondary = el("span", "vpe-sub-sub");
        secondary.textContent = sub;
        text.append(secondary);
      }
      item.append(check, text);
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelect();
      });
      row.append(item);

      if (removable) {
        const remove = el("button", "vpe-sub-remove", "&#215;");
        remove.type = "button";
        remove.title = "Remove this subtitle";
        remove.setAttribute("aria-label", "Remove " + name);
        remove.addEventListener("click", (e) => {
          e.stopPropagation();
          if (typeof onRemove === "function") onRemove(removable);
          else this.removeSubtitle(removable);
        });
        row.append(remove);
      }
      return row;
    },

    toggleSubtitlePanel() {
      const open = this.ui.subPanel.hidden;
      this.ui.subPanel.hidden = !open;
      this.ui.btnSub.classList.toggle("vpe-on", open);
      this.ui.btnSub.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        this.closeSpeedPanel();
        this.closeAudioPanel();
        const wrap = this.ui.subWrap.getBoundingClientRect();
        const bar = this.ui.bar.getBoundingClientRect();
        this.ui.subPanel.style.setProperty(
          "--vpe-sub-lift",
          Math.max(0, Math.round(wrap.top - bar.top)) + "px",
        );
        this.paintSubtitles();
      }
      this.paintChrome();
      this.scheduleIdleHide();
    },

    closeSubtitlePanel() {
      if (this.ui.subPanel.hidden) return;
      this.ui.subPanel.hidden = true;
      this.ui.btnSub.classList.remove("vpe-on");
      this.ui.btnSub.setAttribute("aria-expanded", "false");
      this.paintChrome();
    },

    selectSubtitle(track) {
      this.subtitleTouched = true;
      if (!track) {
        this.subtitleLanguage = "";
        this.deactivateSubtitles();
        this.pushSettings();
        this.closeSubtitlePanel();
        this.showNote("Subtitles off");
        return;
      }

      this.activateSubtitle(track);
      // Only an embedded track has a language tag worth carrying to the next
      // video. An external file is tied to this page and is not remembered.
      if (!this.externalSubs.has(track)) {
        this.subtitleLanguage = String(track.language || "").toLowerCase();
        this.pushSettings();
      }
      this.closeSubtitlePanel();
      this.showNote(
        "Subtitles: " +
          this.subtitleParts(track, this.subtitleTracks().indexOf(track)).name,
      );
    },

    async addSubtitleFile(file) {
      try {
        if (!file) return;
        if (file.size > 8 * 1024 * 1024) {
          this.showNote("Subtitle file is too large");
          return;
        }
        const name = file.name || "subtitle";
        const ext = name.split(".").pop().toLowerCase();
        if (!/^(vtt|srt|sub|ass|ssa)$/.test(ext)) {
          this.showNote("Unsupported subtitle file: " + ext.toUpperCase());
          return;
        }

        const text = decodeSubtitleBytes(
          new Uint8Array(await file.arrayBuffer()),
        );
        const vtt = subtitleToVtt(text, name);
        if (!vtt.includes("-->")) throw new Error("no cues");

        // Choosing the same file again should switch to it, not stack a
        // duplicate entry in the menu.
        for (const info of this.externalSubs.values()) {
          if (info.name === name && info.size === file.size) {
            this.subtitleTouched = true;
            this.activateSubtitle(info.track);
            this.closeSubtitlePanel();
            this.showNote("Subtitles: " + name);
            return;
          }
        }

        const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
        const trackEl = document.createElement("track");
        trackEl.kind = "subtitles";
        trackEl.label = name;
        trackEl.src = url;
        trackEl.default = false;
        this.v.appendChild(trackEl);
        const track = trackEl.track;
        if (!track) {
          trackEl.remove();
          URL.revokeObjectURL(url);
          throw new Error("track unavailable");
        }

        this.externalSubs.set(track, {
          el: trackEl,
          url,
          name,
          size: file.size,
          track,
        });
        trackEl.addEventListener(
          "error",
          () => {
            this.removeSubtitle(track);
            this.showNote("Could not read " + name);
          },
          { once: true },
        );
        // Setting hidden starts the fetch and gives us activeCues without
        // turning on the browser's own rendering. Cues arrive asynchronously,
        // and a load that finishes while paused does not necessarily produce a
        // cuechange, so refresh once the file has parsed.
        track.mode = "hidden";
        trackEl.addEventListener(
          "load",
          () => {
            this.subCueKey = null;
            this.updateSubtitleText();
            // The list was painted before the external file had parsed its
            // cues, so it is still showing "No cues" at this point.
            if (this.ui.cueListPanel && !this.ui.cueListPanel.hidden) {
              this.renderCueList();
              this.syncCueListScroll();
            }
          },
          { once: true },
        );
        this.subtitleTouched = true;
        this.activateSubtitle(track);
        this.closeSubtitlePanel();
        this.showNote("Subtitles: " + name);
      } catch {
        this.showNote("Could not read that subtitle file");
      }
    },

  });
})();
