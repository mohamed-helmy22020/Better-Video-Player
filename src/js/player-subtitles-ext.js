(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID,PAGE_URL,SPEEDS,MIN_RESUME_SEC,TAIL_SEC,SEEK_STEP,SKIP_STEP,FRAME_STEP,VOLUME_WHEEL_STEP,SPEED_WHEEL_STEP,THUMB_W,THUMB_H,IDLE_HIDE_MS,ZONE_MARGIN,THUMB_SETTLE_MS,THUMB_FETCH_BUDGET,THUMB_CACHE_MAX,ICON,clamp,detents,PUNCT_BY_CODE,keyFromCode,stepped,store,ask,svg,el,fmt,languageName,langNames,decodeSubtitleBytes,srtToVtt,splitAssFields,assToVtt,normalizeVtt,subtitleToVtt,CUE_TAGS,WORD_PLACEHOLDER,wordLookupHref,cueWordSegmenter,appendCueWord,appendCueText,appendCueNode,cueToFragment,debounce,waitForVideo,buildUI } = VPE;
  Object.assign(Player.prototype, {
    removeSubtitle(track) {
      const info = this.externalSubs.get(track);
      if (!info) return;
      this.subtitleTouched = true;
      this.externalSubs.delete(track);
      if (this.activeSubtitle === track) {
        track.removeEventListener("cuechange", this.subCueHandler);
        this.activeSubtitle = null;
        this.subCueKey = null;
        this.updateSubtitleText();
      }
      try {
        info.el.remove();
      } catch {
        /* already gone */
      }
      try {
        URL.revokeObjectURL(info.url);
      } catch {
        /* already revoked */
      }
      this.showNote("Removed " + info.name);
      this.syncSubtitles();
    },

    /**
     * Draw the cues the active track reports at the current playback time.
     * `timeupdate` calls this several times a second while the cue set barely
     * ever changes, so the rendered cue key is compared first; only a genuine
     * change rebuilds the nodes.
     */
    updateSubtitleText() {
      const box = this.ui.subs;
      const cues =
        this.activeSubtitle && this.activeSubtitle.activeCues
          ? Array.from(this.activeSubtitle.activeCues)
          : [];
      const key = cues
        .map((c) => [c.id, c.startTime, c.endTime, c.text].join("\u0001"))
        .join("\u0002");
      if (key === this.subCueKey) return;
      this.subCueKey = key;
      box.textContent = "";
      if (!cues.length) {
        box.hidden = true;
        return;
      }
      for (const cue of cues)
        box.append(cueToFragment(cue, this.wordLookupUrl));
      box.hidden = false;
    },

  });
})();
