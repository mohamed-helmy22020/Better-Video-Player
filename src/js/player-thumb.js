(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID,PAGE_URL,SPEEDS,MIN_RESUME_SEC,TAIL_SEC,SEEK_STEP,SKIP_STEP,FRAME_STEP,VOLUME_WHEEL_STEP,SPEED_WHEEL_STEP,THUMB_W,THUMB_H,IDLE_HIDE_MS,ZONE_MARGIN,THUMB_SETTLE_MS,THUMB_FETCH_BUDGET,THUMB_CACHE_MAX,ICON,clamp,detents,PUNCT_BY_CODE,keyFromCode,stepped,store,ask,svg,el,fmt,languageName,langNames,decodeSubtitleBytes,srtToVtt,splitAssFields,assToVtt,normalizeVtt,subtitleToVtt,CUE_TAGS,WORD_PLACEHOLDER,wordLookupHref,cueWordSegmenter,appendCueWord,appendCueText,appendCueNode,cueToFragment,debounce,waitForVideo,buildUI } = VPE;
  Object.assign(Player.prototype, {
    thumbStep() {
      const d = this.duration();
      return d > 0 ? Math.max(2, Math.ceil(d / 40)) : 5; // ~40 grabs per video
    },

    thumbKey(t) {
      const step = this.thumbStep();
      return clamp(
        Math.round(t / step) * step,
        0,
        Math.max(0, this.duration() - 0.1),
      );
    },

    bufferedAt(media, t) {
      const b = media.buffered;
      for (let i = 0; i < b.length; i++) {
        if (t >= b.start(i) && t <= b.end(i)) return true;
      }
      return false;
    },

    ensureThumbVideo() {
      if (this.thumbVideo) return this.thumbVideo;
      const src = this.v.currentSrc || this.v.src;
      if (!src) return null;

      // This element only decodes frames, it must never be heard. Muting is
      // enforced rather than merely set: the handler puts it straight back if
      // anything unmutes it or it ever starts playing, and the attribute is
      // present so the state survives a src change.
      const t = document.createElement("video");
      t.setAttribute("muted", "");
      t.muted = true;
      t.defaultMuted = true;
      t.volume = 0;
      t.controls = false;
      t.autoplay = false;
      t.disableRemotePlayback = true;
      t.setAttribute("playsinline", "");
      t.setAttribute("preload", "auto");
      t.setAttribute("aria-hidden", "true");
      t.style.cssText =
        "position:absolute;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";

      t.addEventListener("volumechange", () => {
        if (!t.muted || t.volume !== 0) {
          t.muted = true;
          t.volume = 0;
        }
      });
      // Decoding happens by seeking while paused, so any play() is a bug.
      t.addEventListener("play", () => t.pause());

      t.src = src;
      this.ui.stage.appendChild(t);
      this.thumbVideo = t;
      return t;
    },

    requestThumb(t) {
      if (this.duration() <= 0) return;
      const key = this.thumbKey(t);
      this.previewT = t;

      const hit = this.thumbCache.get(key);
      if (hit) {
        this.paintThumb(hit);
        return;
      }

      // Never leave a frame from another position sitting under this
      // position's timestamp.
      this.clearThumb();
      clearTimeout(this.thumbSettle);
      this.thumbSettle = setTimeout(() => this.grabAt(key), THUMB_SETTLE_MS);
    },

    grabAt(t) {
      if (t == null || this.duration() <= 0) return;
      if (this.thumbCache.has(t)) return;
      if (this.thumbInflight != null) {
        this.thumbPending = t; // one grab at a time; this one runs next
        return;
      }

      const tv = this.ensureThumbVideo();
      if (!tv) return;

      const free = this.bufferedAt(this.v, t) || this.bufferedAt(tv, t);
      if (!free && this.thumbFetches >= THUMB_FETCH_BUDGET) return;

      this.thumbInflight = t;

      const seek = () => {
        if (this.thumbInflight !== t) return;
        try {
          // Stay paused across the seek: seeking something that is playing
          // would blip its audio into the room.
          tv.pause();
          tv.muted = true;
          tv.volume = 0;
          tv.currentTime = t;
        } catch {
          this.finishThumb();
        }
      };
      // Seeking before metadata is silently dropped, so wait for it on a cold
      // cache instead of guessing with a timeout.
      if (tv.readyState >= 1) seek();
      else tv.addEventListener("loadedmetadata", seek, { once: true });
      if (!free) this.thumbFetches++;

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        tv.removeEventListener("seeked", onSeeked);
        this.finishThumb();
      };
      const onSeeked = () => {
        if (this.thumbInflight === t) {
          try {
            if (tv.videoWidth && tv.videoHeight) this.storeThumb(tv, t);
          } catch {
            /* decoder hiccup: leave this position uncached and carry on */
          }
        }
        done();
      };
      const guard = setTimeout(done, 4000); // unseekable position, e.g. a bad range

      tv.addEventListener("seeked", onSeeked);
    },

    finishThumb() {
      this.thumbInflight = null;
      const next = this.thumbPending;
      this.thumbPending = null;
      if (next != null && !this.thumbCache.has(next)) this.grabAt(next);
    },

    storeThumb(tv, t) {
      const W = THUMB_W;
      // The window of acceptable shapes, scaled with W rather than written as
      // fixed pixels, so changing the preview width cannot leave a tall video
      // clipped or a very wide one blown up past its own resolution.
      const H = clamp(
        Math.round((W * tv.videoHeight) / tv.videoWidth),
        Math.round(W * 0.425),
        Math.round(W * 1.125),
      );

      // Handed to the preview as a canvas rather than a data URL: a redirect to
      // another host taints the canvas, and toDataURL would then throw and
      // disable previews for the rest of the session. Drawing a tainted canvas
      // into the page is still perfectly legal.
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      canvas.getContext("2d").drawImage(tv, 0, 0, W, H);

      const entry = { canvas, h: H };
      this.thumbCache.set(t, entry);
      if (this.thumbCache.size > THUMB_CACHE_MAX) {
        this.thumbCache.delete(this.thumbCache.keys().next().value);
      }

      // The pointer may have moved on while this frame was being decoded.
      if (this.thumbKey(this.previewT) === t) this.paintThumb(entry);
    },

    paintThumb(entry) {
      const c = this.ui.previewThumb;
      if (c.width !== entry.canvas.width || c.height !== entry.canvas.height) {
        c.width = entry.canvas.width;
        c.height = entry.canvas.height;
      }
      const ctx = c.getContext("2d");
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(entry.canvas, 0, 0);
      c.style.height = entry.h + "px";
    },

    clearThumb() {
      const c = this.ui.previewThumb;
      c.style.height = "0px"; // collapses to just the timestamp
      c.getContext("2d").clearRect(0, 0, c.width, c.height);
    },

  });
})();
