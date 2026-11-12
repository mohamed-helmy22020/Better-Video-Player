(() => {
  const VPE = globalThis.__VPE__;
  const { el, svg, ICON, SPEEDS, THUMB_W, THUMB_H } = VPE;

  function buildUI(video) {
    document.documentElement.classList.add("vpe-page");

    // Give the tab a proper favicon instead of the browser's default video icon.
    try {
      const href =
        (chrome && chrome.runtime && typeof chrome.runtime.getURL === "function")
          ? chrome.runtime.getURL("icons/icon32.png")
          : "../../icons/icon32.png";
      const link = document.createElement("link");
      link.rel = "icon";
      link.type = "image/png";
      link.href = href;
      (document.head || document.documentElement).appendChild(link);
    } catch {
      /* ignore: favicon is cosmetic */
    }

    // Chrome/Brave render their own control strip for bare video documents.
    for (const n of document.querySelectorAll(
      "media-controls, #media-controls, .media-controls",
    )) {
      n.remove();
    }

    const stage = el("div", "vpe-stage");
    if (video.parentNode) video.parentNode.insertBefore(stage, video);
    else document.body.appendChild(stage);
    stage.appendChild(video); // DOM move: playback is not interrupted

    // Hide everything else the media document rendered (title, controls...).
    // The stage is hidden from the outside in, not just at the top level: it
    // can sit inside a wrapper, and hiding that wrapper would take the player
    // down with it. Brave's own bare-video document puts the <video> straight
    // in the body, so this loop does one pass there - but the nesting is not
    // guaranteed across browsers or future versions.
    const hideSiblings = () => {
      if (!document.body || !document.body.contains(stage)) return;
      // Stop at <body>: never walk past it, or a stage that somehow ended up
      // outside it would take <body> and <head> down with it.
      for (
        let node = stage;
        node && node !== document.body && node !== document.documentElement;
        node = node.parentNode
      ) {
        const parent = node.parentNode;
        if (!parent) break;
        for (const child of parent.children) {
          if (child !== node)
            child.style.setProperty("display", "none", "important");
        }
      }
    };
    hideSiblings();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", hideSiblings, {
        once: true,
      });
    }
    new MutationObserver(hideSiblings).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    video.removeAttribute("controls");
    video.setAttribute("playsinline", "");
    video.setAttribute("preload", "metadata");
    video.setAttribute("tabindex", "-1");

    /* ---- centre play / pause badge ---- */
    const center = el("div", "vpe-center", svg(ICON.play));
    center.setAttribute("role", "button");
    center.setAttribute("aria-label", "Play");

    /* ---- progress row ---- */
    const seek = el("div", "vpe-seek", null);
    seek.setAttribute("role", "slider");
    seek.setAttribute("aria-label", "Seek");
    seek.setAttribute("tabindex", "0");

    const buffered = el("div", "vpe-buf");
    const played = el("div", "vpe-played");
    const abMarks = el("div", "vpe-ab-marks");
    const abRange = el("i", "vpe-ab-range");
    const abMarkA = el("i", "vpe-ab-mark vpe-ab-mark-a");
    const abMarkB = el("i", "vpe-ab-mark vpe-ab-mark-b");
    abMarks.append(abRange, abMarkA, abMarkB);
    const knob = el("div", "vpe-knob");

    seek.append(buffered, played, abMarks, knob);

    /* ---- hover preview: thumbnail + time ---- */
    const preview = el("div", "vpe-preview");
    // A canvas rather than a background-image data URL: when the media comes
    // from another host (a redirect to a CDN, say) the canvas is tainted and
    // toDataURL would throw, killing previews for the rest of the session.
    // Painting a tainted canvas into the page is still fine.
    const previewThumb = el("canvas", "vpe-thumb");
    previewThumb.width = THUMB_W;
    previewThumb.height = THUMB_H;
    previewThumb.style.height = "0px";
    preview.style.setProperty("--vpe-thumb-w", THUMB_W + "px");
    const previewTime = el("div", "vpe-prevtime", "0:00");
    preview.append(previewThumb, previewTime);

    /* ---- button row ---- */
    const row = el("div", "vpe-row");

    const btnPlay = el("button", "vpe-b vpe-btn-play", svg(ICON.play));
    btnPlay.title = "Play / pause  (Space)";

    const btnBack = el("button", "vpe-b vpe-chip", "&#8630;&nbsp;10");
    btnBack.title = "Back 10 seconds  (J)";

    const btnFwd = el("button", "vpe-b vpe-chip", "10&nbsp;&#8631;");
    btnFwd.title = "Forward 10 seconds  (L)";

    const time = el("div", "vpe-time", "0:00 / 0:00");

    const speedBtn = el("button", "vpe-b vpe-speed", "1.0x");
    speedBtn.title = "Playback speed  ( < / > , or scroll over this )";

    const speedDec = el(
      "button",
      "vpe-b vpe-chip vpe-speed-step vpe-speed-dec",
      "&minus;",
    );
    speedDec.title = "Slower by 0.1  ( < , or scroll down )";

    const speedInc = el(
      "button",
      "vpe-b vpe-chip vpe-speed-step vpe-speed-inc",
      "+",
    );
    speedInc.title = "Faster by 0.1  ( > , or scroll up )";

    /* Horizontal speed slider, revealed by the speed button. Values are in
       tenths (1..20) because range inputs step badly on fractions. */
    const speedPanel = el("div", "vpe-speed-panel");
    speedPanel.hidden = true;

    const speedVal = el("div", "vpe-speed-val", "1.0x");

    const speedSlider = el("input", "vpe-speed-slider");
    speedSlider.type = "range";
    speedSlider.min = "1";
    speedSlider.max = String(SPEEDS.length);
    speedSlider.step = "1";
    speedSlider.value = "10";
    speedSlider.setAttribute("aria-label", "Playback speed");

    const speedScale = el("div", "vpe-speed-scale");
    speedScale.append(el("span", null, "0.1x"), el("span", null, "2.0x"));

    speedPanel.append(speedVal, speedSlider, speedScale);

    const btnSave = el("button", "vpe-b vpe-btn-save", svg(ICON.saveOn));
    btnSave.title = "Saving position: on  (S)";

    /* Audio track picker. Hidden until the browser reports more than one
       selectable track; see syncAudio(). */
    const btnAudio = el("button", "vpe-b vpe-btn-audio", svg(ICON.audio));
    btnAudio.title = "Audio track";
    btnAudio.setAttribute("aria-haspopup", "true");
    btnAudio.setAttribute("aria-expanded", "false");

    const audioList = el("div", "vpe-audio-list");
    audioList.setAttribute("role", "menu");
    audioList.setAttribute("aria-label", "Audio tracks");

    const audioPanel = el("div", "vpe-audio-panel");
    audioPanel.hidden = true;
    audioPanel.append(audioList);

    const audioWrap = el("div", "vpe-audio-wrap");
    audioWrap.hidden = true;
    audioWrap.append(btnAudio, audioPanel);

    /* Subtitle picker. Unlike audio, this is always present: a file with no
       embedded subtitle track still has "Add subtitle file..." in the panel. */
    const btnSub = el("button", "vpe-b vpe-btn-sub", svg(ICON.subtitle));
    btnSub.title = "Subtitles  (C)";
    btnSub.setAttribute("aria-haspopup", "true");
    btnSub.setAttribute("aria-expanded", "false");

    const subList = el("div", "vpe-sub-list");
    subList.setAttribute("role", "menu");
    subList.setAttribute("aria-label", "Subtitles");

    const subFile = el("input", "vpe-sub-file");
    subFile.type = "file";
    subFile.accept = ".vtt,.srt,.sub,.ass,.ssa,text/vtt,application/x-subrip";
    subFile.tabIndex = -1;

    const subAdd = el(
      "button",
      "vpe-sub-add",
      "&#43;&nbsp;Add subtitle file&hellip;",
    );
    subAdd.type = "button";
    subAdd.title = "Load a WebVTT, SRT or ASS/SSA subtitle file";

    const subPanel = el("div", "vpe-sub-panel");
    subPanel.hidden = true;
    subPanel.append(subList, subAdd, subFile);

    const subWrap = el("div", "vpe-sub-wrap");
    subWrap.append(btnSub, subPanel);

    const btnMute = el("button", "vpe-b vpe-btn-mute", svg(ICON.volMax));
    btnMute.title = "Mute  (M)";

    const volume = el("input", "vpe-vol");
    volume.type = "range";
    volume.min = "0";
    volume.max = "1";
    volume.step = "0.01";
    volume.title = "Volume  (up / down arrows, or scroll over this )";

    const btnPip = el("button", "vpe-b vpe-btn-pip", svg(ICON.pip));
    btnPip.title = "Picture in picture  (P)";

    const btnFs = el("button", "vpe-b vpe-btn-fs", svg(ICON.fsEnter));
    btnFs.title = "Fullscreen  (F)";

    const btnKeys = el("button", "vpe-b vpe-btn-keys", "?");
    btnKeys.title = "Keyboard shortcuts";

    const speedWrap = el("div", "vpe-speed-wrap");
    speedWrap.append(speedDec, speedBtn, speedInc, speedPanel);

    row.append(
      btnBack,
      btnPlay,
      btnFwd,
      time,
      btnMute,
      volume,
      el("div", "vpe-spacer"),
      speedWrap,
      btnSave,
      audioWrap,
      subWrap,
      btnPip,
      btnFs,
      btnKeys,
    );

    const bar = el("div", "vpe-bar");
    bar.append(seek, row);

    /* ---- shortcuts sheet ---- */
    const keys = el("div", "vpe-keys");
    keys.hidden = true;
    keys.innerHTML = [
      ["Space / K", "Play / pause"],
      ["J / L", "Back / forward 10s"],
      ["I / O", "Set A / B point"],
      ["R", "Toggle A-B loop"],
      ["X", "Clear A-B loop"],
      ["&larr; / &rarr;", "Back / forward 5s"],
      ["&uarr; / &darr;", "Volume up / down"],
      ["M", "Mute"],
      ["A", "Cycle audio track"],
      ["C", "Subtitles menu"],
      ["[ / ]", "Subtitle sync -0.1 / +0.1s"],
      ["S", "Turn position saving on / off"],
      ["F", "Fullscreen"],
      ["P", "Picture in picture"],
      ["&lt; / &gt;", "Slower / faster"],
      [", / .", "Step one frame"],
      ["0 - 9", "Jump to 0% - 90%"],
      ["Home / End", "Start / end"],
      ["?", "This list"],
    ]
      .map(
        ([k, d]) =>
          `<div class="vpe-keyrow"><kbd>${k}</kbd><span>${d}</span></div>`,
      )
      .join("");

    const note = el("div", "vpe-note");
    note.hidden = true;

    /* Right-click menu. It mirrors the control bar so the same actions are
       reachable from the picture itself, without having to find the bar. */
    const context = el("div", "vpe-context");
    context.hidden = true;
    context.setAttribute("role", "menu");
    context.setAttribute("aria-label", "Player controls");

    /* Custom caption layer. Native cue rendering would be one more part of the
       browser's shadow UI that cannot be styled or moved clear of the control
       bar, so the player draws the cues itself. */
    const subs = el("div", "vpe-subs");
    subs.hidden = true;

    const ui = el("div", "vpe-ui");
    ui.append(center, preview, subs, bar, keys, note, context);
    stage.appendChild(ui);

    return {
      stage,
      ui,
      center,
      seek,
      buffered,
      played,
      abMarks,
      abRange,
      abMarkA,
      abMarkB,
      knob,
      preview,
      previewThumb,
      previewTime,
      time,
      bar,
      row,
      btnPlay,
      btnBack,
      btnFwd,
      btnMute,
      btnPip,
      btnFs,
      btnKeys,
      btnSpeed: speedBtn,
      speedWrap,
      btnSpeedDec: speedDec,
      btnSpeedInc: speedInc,
      speedPanel,
      speedSlider,
      speedVal,
      btnSave,
      btnAudio,
      audioWrap,
      audioPanel,
      audioList,
      btnSub,
      subWrap,
      subPanel,
      subList,
      subAdd,
      subFile,
      subs,
      volume,
      keys,
      note,
      context,
    };
  }

  Object.assign(VPE, { buildUI });
})();
