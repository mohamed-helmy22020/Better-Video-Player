(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { ID,PAGE_URL,SPEEDS,MIN_RESUME_SEC,TAIL_SEC,SEEK_STEP,SKIP_STEP,FRAME_STEP,VOLUME_WHEEL_STEP,SPEED_WHEEL_STEP,THUMB_W,THUMB_H,IDLE_HIDE_MS,ZONE_MARGIN,THUMB_SETTLE_MS,THUMB_FETCH_BUDGET,THUMB_CACHE_MAX,ICON,clamp,detents,PUNCT_BY_CODE,keyFromCode,stepped,store,ask,svg,el,fmt,languageName,langNames,decodeSubtitleBytes,srtToVtt,splitAssFields,assToVtt,normalizeVtt,subtitleToVtt,CUE_TAGS,WORD_PLACEHOLDER,wordLookupHref,cueWordSegmenter,appendCueWord,appendCueText,appendCueNode,cueToFragment,debounce,waitForVideo,buildUI } = VPE;
  Object.assign(Player.prototype, {
    bind() {
      const v = this.v;
      const ui = this.ui;

      /* --- transport --- */
      ui.btnPlay.addEventListener("click", (e) => {
        e.stopPropagation();
        this.togglePlay();
      });
      ui.center.addEventListener("click", (e) => {
        e.stopPropagation();
        this.togglePlay();
      });
      ui.btnBack.addEventListener("click", (e) => {
        e.stopPropagation();
        this.skip(-this.skipStep);
      });
      ui.btnFwd.addEventListener("click", (e) => {
        e.stopPropagation();
        this.skip(this.skipStep);
      });
      ui.time.addEventListener("click", (e) => {
        e.stopPropagation();
        this.cycleTimeDisplay();
      });

      // NB: deliberately no click handler on the <video> itself. Clicks on the
      // picture are handled once, on the stage, otherwise every click toggles
      // play/pause twice and appears to do nothing.
      v.addEventListener("play", () => {
        this.paintPlayState();
        this.wake();
      });
      v.addEventListener("pause", () => {
        this.paintPlayState();
        this.wake();
        this.persist();
      });
      v.addEventListener("ended", () => {
        this.paintPlayState();
        this.wake();
        this.forget(); // finished: drop the resume point
      });

      /* --- seek bar --- */
      ui.seek.addEventListener("pointerdown", (e) => {
        // Right-click opens the A-B point menu; it must not start a drag or
        // move the playhead.
        if (e.button !== 0) return;
        if (this.duration() <= 0) return;
        this.dragging = true;
        ui.seek.classList.add("vpe-dragging");
        this.wake();
        this.paintChrome();
        this.paintSeek(e.clientX, true);
        // Capture keeps the drag alive if the pointer leaves the bar, but it
        // is best-effort: it throws for stale or synthetic pointer ids.
        try {
          ui.seek.setPointerCapture(e.pointerId);
        } catch {
          /* drag still works, it just stops at the bar edge */
        }
      });
      // Hover only previews the target: the playhead stays where it is and the
      // progress bar does not move. Once a drag is in progress it has to track.
      ui.seek.addEventListener("pointermove", (e) => {
        if (this.duration() <= 0) return;
        this.paintSeek(e.clientX, this.dragging);
      });
      ui.seek.addEventListener("pointerleave", () => {
        this.hidePreview();
        if (!this.dragging) this.paintTime();
      });
      const endDrag = (e) => {
        if (!this.dragging) return;
        this.dragging = false;
        ui.seek.classList.remove("vpe-dragging");
        this.paintChrome();
        try {
          ui.seek.releasePointerCapture(e.pointerId);
        } catch {
          /* pointer already released */
        }
        this.seekTo(this.timeFromX(e.clientX));
        this.savePosition();
      };
      ui.seek.addEventListener("pointerup", endDrag);
      ui.seek.addEventListener("pointercancel", endDrag);
      ui.seek.addEventListener("pointerenter", () => this.wake());
      ui.seek.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft") {
          this.skip(-this.seekStep);
          e.preventDefault();
        } else if (e.key === "ArrowRight") {
          this.skip(this.seekStep);
          e.preventDefault();
        }
      });

      /* --- progress / buffering --- */
      // Captions are refreshed here as well as on cuechange: some engines are
      // late or silent about cue changes after a seek, and the cue-key check
      // in updateSubtitleText keeps the common case free.
      v.addEventListener("timeupdate", () => {
        this.paintTime();
        this.updateSubtitleText();
        this.syncCueListScroll();
      });
      v.addEventListener("progress", () => this.paintBuffered());
      v.addEventListener("durationchange", () => this.paintAll());
      v.addEventListener("seeking", () => this.paintTime());
      v.addEventListener("seeked", () => {
        this.paintTime();
        this.updateSubtitleText();
        this.savePosition();
      });
      v.addEventListener("ratechange", () => {
        this.paintSpeed();
        this.pushSettings();
        this.savePosition();
      });
      v.addEventListener("waiting", () =>
        this.ui.bar.classList.add("vpe-stalled"),
      );
      v.addEventListener("playing", () =>
        this.ui.bar.classList.remove("vpe-stalled"),
      );

      /* --- volume --- */
      ui.volume.addEventListener("input", () => {
        const val = Number(ui.volume.value);
        v.volume = val;
        if (val > 0 && v.muted) v.muted = false;
        this.paintVolume();
        this.pushSettings();
      });
      ui.btnMute.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleMute();
      });
      v.addEventListener("volumechange", () => {
        this.paintVolume();
        this.pushSettings();
      });

      /* --- scroll wheel over the volume and speed controls --- */
      // passive: false because the whole point is to replace the default
      // action: scrolling there must change the control, not scroll the page.
      // preventDefault also suppresses Chromium's own wheel handling on
      // <input type=range>, so the volume does not move twice.
      //
      // The speed group is bound directly: the wheel reaches it reliably,
      // because the -/+ chips and the button are all comfortably sized.
      ui.speedWrap.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          this.nudgeSpeedBy(detents(e));
        },
        { passive: false },
      );

      // The volume slider cannot be bound the same way. It is a 4px strip, and
      // a wheel aimed at it is delivered to the button row behind it rather
      // than to the input - so a listener on the input would never fire. It is
      // also a miserable thing to aim at by hand. So the row takes the wheel
      // and works out the target from the pointer position, testing a band as
      // tall as the whole row: the strip stays exactly as thin as it looks,
      // while the scroll target becomes the full height of the button row.
      ui.row.addEventListener(
        "wheel",
        (e) => {
          // Scrollable panels live inside the row. Their wheel must reach the
          // browser's own scrolling instead of being swallowed by the bar.
          const t = e.target instanceof Element ? e.target : null;
          if (
            t &&
            t.closest(".vpe-cuelist-panel, .vpe-sub-panel, .vpe-audio-panel")
          )
            return;
          e.preventDefault(); // the bar is a fixed overlay; never scroll past it
          if (this.pointerOverControl(e, ui.volume))
            this.nudgeVolume(detents(e));
        },
        { passive: false },
      );

      /* --- speed --- */
      ui.btnSpeed.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleSpeedPanel();
      });
      ui.btnSpeedDec.addEventListener("click", (e) => {
        e.stopPropagation();
        this.nudgeSpeed(-1);
      });
      ui.btnSpeedInc.addEventListener("click", (e) => {
        e.stopPropagation();
        this.nudgeSpeed(1);
      });
      ui.speedSlider.addEventListener("input", () => {
        this.setSpeed(Number(ui.speedSlider.value) / 10);
      });
      // A drag on the slider must not be mistaken for a click on the picture.
      for (const evt of ["pointerdown", "pointerup", "click"]) {
        ui.speedPanel.addEventListener(evt, (e) => e.stopPropagation());
      }

      /* --- position saving --- */
      ui.btnSave.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleSaving();
      });

      /* --- audio track --- */
      ui.btnAudio.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleAudioPanel();
      });
      // A drag on the panel must not fall through to the picture.
      for (const evt of ["pointerdown", "pointerup", "click"]) {
        ui.audioPanel.addEventListener(evt, (e) => e.stopPropagation());
      }
      this.bindAudioTracks();

      /* --- subtitles --- */
      ui.btnSub.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleSubtitlePanel();
      });
      for (const evt of ["pointerdown", "pointerup", "click"]) {
        ui.subPanel.addEventListener(evt, (e) => e.stopPropagation());
      }
      ui.subAdd.addEventListener("click", (e) => {
        e.stopPropagation();
        ui.subFile.click();
      });
      ui.subFile.addEventListener("change", async () => {
        const file = ui.subFile.files && ui.subFile.files[0];
        // Clearing the value lets the same file be chosen twice in a row;
        // without it the second change event never fires.
        ui.subFile.value = "";
        if (file) {
          await this.addSubtitleFile(file);
          if (this.ui.contextSubPanel && !this.ui.contextSubPanel.hidden) {
            this.renderContextSubtitlePanel(this.ui.contextSubList);
          }
          if (this.ui.context && !this.ui.context.hidden) this.paintContextMenu();
        }
      });

      /* --- right-click menu --- */
      ui.stage.addEventListener("contextmenu", (e) => {
        const t = e.target instanceof Element ? e.target : null;
        // Right-clicking the progress bar opens a small menu with A-B loop
        // point setters instead of the main menu.
        const seek = t && t.closest ? t.closest(".vpe-seek") : null;
        if (seek) {
          e.preventDefault();
          e.stopPropagation();
          this.openProgressContextMenu(e.clientX, e.clientY);
          return;
        }
        // Right-clicking a cue in the cue list opens a small cue menu with
        // the same actions as the row's buttons, instead of the main menu.
        const cueItem = t && t.closest ? t.closest(".vpe-cuelist-item") : null;
        const cueList = t && t.closest ? t.closest(".vpe-cuelist-list") : null;
        if (cueItem && cueList && cueList.contains(cueItem)) {
          e.preventDefault();
          e.stopPropagation();
          this.openCueContextMenu(
            e.clientX,
            e.clientY,
            Number(cueItem.dataset.index),
          );
          return;
        }
        // The panels keep their native menu: they can contain text a user may
        // want to copy. Everywhere else the player's own menu replaces it.
        if (
          t &&
          t.closest(
            ".vpe-context, .vpe-speed-panel, .vpe-audio-panel, .vpe-sub-panel, .vpe-ab-panel, .vpe-gear-panel, .vpe-ctx-sub-panel, .vpe-subquick-panel, .vpe-cuelist-panel",
          )
        )
          return;
        e.preventDefault();
        this.openContextMenu(e.clientX, e.clientY);
      });
      // A click inside the menu belongs to the menu, not to the picture below.
      for (const evt of ["pointerdown", "pointerup", "click"]) {
        ui.context.addEventListener(evt, (e) => e.stopPropagation());
      }
      ui.context.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      ui.context.addEventListener("keydown", (e) => this.onContextKey(e));

      /* --- picture in picture / fullscreen --- */
      if (
        !document.pictureInPictureEnabled ||
        typeof v.requestPictureInPicture !== "function"
      ) {
        ui.btnPip.remove();
      } else {
        v.removeAttribute("disablepictureinpicture");
        ui.btnPip.addEventListener("click", (e) => {
          e.stopPropagation();
          this.togglePip();
        });
        document.addEventListener("enterpictureinpicture", () =>
          ui.bar.classList.add("vpe-pip-on"),
        );
        document.addEventListener("leavepictureinpicture", () =>
          ui.bar.classList.remove("vpe-pip-on"),
        );
      }

      ui.btnFs.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleFullscreen();
      });
      document.addEventListener("fullscreenchange", () => {
        ui.btnFs.innerHTML = svg(
          document.fullscreenElement ? ICON.fsExit : ICON.fsEnter,
        );
        // The bar moves with the viewport, so the reveal strip has to be
        // measured again and the pointer re-tested against it: after the switch
        // the cursor is usually nowhere near where the bar now is.
        const rezone = () => {
          this.measureZone();
          const p = this.lastPointer;
          this.setPointerNearControls(!!p && p.y >= this.zoneTop);
        };
        rezone();
        // Fullscreen can settle its layout a frame late, so measure once more
        // when the new geometry is definitely in place.
        requestAnimationFrame(rezone);
        // Show the controls straight after the switch, then let the normal
        // idle timer take them away again.
        this.wake();
      });

      ui.btnKeys.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleKeys();
      });

      /* --- click-to-play on the picture, double click = fullscreen --- */
      let clickTimer = 0;
      ui.stage.addEventListener("click", (e) => {
        // The press that dismissed the context menu also lands here; it must
        // not start playback as a side effect.
        if (Date.now() < this.suppressStageClickUntil) return;
        if (e.target.closest(".vpe-word")) {
          // Opening a word lookup should not leave playback running behind
          // the new tab.
          if (this.v && !this.v.paused) this.v.pause();
          return;
        }
        if (
          e.target.closest(".vpe-bar") ||
          e.target.closest(".vpe-keys") ||
          e.target.closest(".vpe-context")
        ) {
          return;
        }
        clearTimeout(clickTimer);
        clickTimer = setTimeout(() => this.togglePlay(), 220);
      });
      ui.stage.addEventListener("dblclick", (e) => {
        if (Date.now() < this.suppressStageClickUntil) return;
        if (e.target.closest(".vpe-word")) {
          // Opening a word lookup should not leave playback running behind
          // the new tab.
          if (this.v && !this.v.paused) this.v.pause();
          return;
        }
        const cueEl = e.target.closest(".vpe-sub-cue");
        if (cueEl && this.openCueLookup(cueEl.textContent || "")) {
          clearTimeout(clickTimer);
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (
          e.target.closest(".vpe-bar") ||
          e.target.closest(".vpe-keys") ||
          e.target.closest(".vpe-context")
        ) {
          return;
        }
        clearTimeout(clickTimer);
        this.toggleFullscreen();
      });

      /* --- idle auto-hide --- */
      for (const evt of [
        "pointermove",
        "pointerdown",
        "touchstart",
        "keydown",
        "focusin",
        "wheel",
      ]) {
        ui.stage.addEventListener(evt, () => this.wake(), {
          passive: true,
        });
      }

      /* --- reveal the controls only near the bottom --- */
      const track = (e) => {
        this.lastPointer = { x: e.clientX, y: e.clientY };
        // Hovering the subtitle layer must not be treated as "near the bar":
        // otherwise the control bar pops up and lifts the cues away from the
        // cursor, making the words impossible to hover. The layer is
        // pointer-events:none, so the event target is whatever sits behind it;
        // test the pointer against the layer's rect instead, which also covers
        // the gaps between two cue lines.
        if (!this.ui.subs.hidden) {
          const r = this.ui.subs.getBoundingClientRect();
          if (
            e.clientX >= r.left &&
            e.clientX <= r.right &&
            e.clientY >= r.top &&
            e.clientY <= r.bottom
          )
            return;
        }
        const t = e.target instanceof Element ? e.target : null;
        if (t && t.closest(".vpe-word")) return;
        this.setPointerNearControls(e.clientY >= this.zoneTop);
      };
      // pointermove covers a mouse; pointerdown is what a tap or a touch
      // produces, and there is no hover to rely on there.
      ui.stage.addEventListener("pointermove", track, { passive: true });
      ui.stage.addEventListener("pointerdown", track, { passive: true });
      // On the stage, not on .vpe-ui: .vpe-ui is pointer-events: none and so
      // never sees a pointerleave at all.
      ui.stage.addEventListener(
        "pointerleave",
        () => {
          this.setPointerNearControls(false);
          this.scheduleIdleHide();
        },
        { passive: true },
      );
      window.addEventListener("resize", () => this.measureZone(), {
        passive: true,
      });

      /* --- close the speed slider on outside click --- */
      document.addEventListener("pointerdown", (e) => {
        // The target is not always an Element: a pointerdown dispatched at the
        // document itself, or delivered while a capture is being released,
        // arrives with a target that has no closest(). Without this guard the
        // handler throws and the panel never closes.
        const t = e.target instanceof Element ? e.target : null;
        // Clicks inside the context-menu subtitle dropdown must not dismiss
        // the context menu (or the dropdown) before the click lands.
        if (t && t.closest(".vpe-ctx-sub-panel")) return;
        if (
          this.ui.speedPanel.hidden === false &&
          !(t && t.closest(".vpe-speed-wrap"))
        ) {
          this.closeSpeedPanel();
        }
        if (
          this.ui.audioPanel.hidden === false &&
          !(t && t.closest(".vpe-audio-wrap"))
        ) {
          this.closeAudioPanel();
        }
        if (
          this.ui.subPanel.hidden === false &&
          !(t && t.closest(".vpe-sub-wrap"))
        ) {
          this.closeSubtitlePanel();
        }
        // Cue list panel is not dismissed by outside clicks; only its button
        // or the X button closes it.
        if (
          this.ui.subQuickPanel &&
          !this.ui.subQuickPanel.hidden &&
          !(t && t.closest(".vpe-subquick-panel, .vpe-btn-subquick"))
        ) {
          this.ui.subQuickPanel.hidden = true;
          if (this.ui.subQuickBtn) this.ui.subQuickBtn.classList.remove("vpe-on");
          this.paintChrome();
        }
        if (
          this.ui.abPanel &&
          this.ui.abPanel.hidden === false &&
          !(t && t.closest(".vpe-ab-wrap"))
        ) {
          this.ui.abPanel.hidden = true;
          if (this.ui.btnAB) this.ui.btnAB.classList.remove("vpe-on");
          this.paintChrome();
        }
        if (
          this.ui.gearPanel &&
          this.ui.gearPanel.hidden === false &&
          !(t && t.closest(".vpe-gear-wrap"))
        ) {
          this.ui.gearPanel.hidden = true;
          if (this.ui.btnGear) this.ui.btnGear.classList.remove("vpe-on");
          this.paintChrome();
        }
        if (
          this.ui.keys.hidden === false &&
          !(t && (t.closest(".vpe-keys") || t.closest(".vpe-btn-keys")))
        ) {
          this.toggleKeys();
        }
        if (
          this.ui.context.hidden === false &&
          !(t && t.closest(".vpe-context"))
        ) {
          // Dismissing the menu with a left click also produces a click on the
          // picture. Swallow that one so the menu does not play/pause the video
          // on its way out.
          if (e.button === 0 && t && this.ui.stage.contains(t)) {
            this.suppressStageClickUntil = Date.now() + 350;
          }
          this.closeContextMenu();
        }
        if (
          this.ui.contextSubPanel &&
          !this.ui.contextSubPanel.hidden &&
          !(t && t.closest(".vpe-ctx-sub-panel"))
        ) {
          this.closeContextSubtitlePanel();
        }
      });

      // Capture-phase dismissal so panels that stopPropagation (such as the
      // cue list) cannot keep an open context menu alive.
      document.addEventListener(
        "pointerdown",
        (e) => {
          const t = e.target instanceof Element ? e.target : null;
          if (this.ui.context.hidden) return;
          if (t && t.closest(".vpe-context")) return;
          this.closeContextMenu();
        },
        true,
      );

      /* --- global shortcuts --- */
      window.addEventListener("keydown", (e) => this.onKey(e), true);

      /* --- save triggers --- */
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") this.persist();
      });
      window.addEventListener("pagehide", () => this.persist());
      window.addEventListener("beforeunload", () => this.persist());
    },

  });
})();
