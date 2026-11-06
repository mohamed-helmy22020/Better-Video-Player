/*
 * Better Video Player - content script.
 *
 * Only activates on "bare" video URLs (the tab URL itself is a video file).
 * The page's own <video> element is kept in place and wrapped, so decoding,
 * streaming and Range requests all stay native; we only replace the controls.
 */

(() => {
  'use strict';

  const ID = globalThis.__VPE_ID__;
  if (!ID) return;
  if (window.top !== window) return; // top frame only
  if (window.__vpeBooted) return;
  window.__vpeBooted = true;

  const PAGE_URL = location.href;
  if (!ID.isDirectVideo(PAGE_URL)) return; // manifest globs are a fast pre-filter only

  /* ================================================================== */
  /* constants                                                          */
  /* ================================================================== */

  const SPEEDS = Array.from({ length: 20 }, (_, i) => Math.round((i + 1) * 10) / 100); // 0.1 .. 2.0
  const MIN_RESUME_SEC = 3; // below this it is not worth restoring
  const TAIL_SEC = 10; // within this of the end the video counts as finished
  const SEEK_STEP = 5; // arrow keys
  const SKIP_STEP = 10; // J / L
  const FRAME_STEP = 1 / 25; // , / .

  // How far one turn of the wheel moves a control. Matched to the nearest
  // existing control so the wheel, the arrow keys and the +/- buttons all feel
  // like the same control: 0.05 is what an arrow key does to the volume, 0.1 is
  // what a +/- button does to the speed.
  const VOLUME_WHEEL_STEP = 0.05;
  const SPEED_WHEEL_STEP = 0.1;

  // Width of a hover-preview frame, in pixels. The single source of truth: the
  // canvas is created at this size so it is never upscaled, and the same number
  // is handed to the stylesheet through --vpe-thumb-w so the displayed size
  // cannot drift away from the pixels actually decoded.
  const THUMB_W = 192;
  const THUMB_H = 108; // 16:9, the shape of the placeholder before a frame lands
  // How long the pointer may sit still before the controls fade out. Any
  // pointermove, key press or focus wakes them again.
  const IDLE_HIDE_MS = 5000;

  // How far above the control bar the pointer has to be before the controls
  // count as "away". They appear a little before the pointer is actually on
  // top of them, so reaching for them does not need to be exact.
  const ZONE_MARGIN = 30;

  // Hover previews. The settle delay stops a sweep across the bar from firing
  // a grab (and a range request) at every step; the budget caps how many
  // genuinely uncached positions we are willing to pull down per page.
  const THUMB_SETTLE_MS = 130;
  const THUMB_FETCH_BUDGET = 24;
  const THUMB_CACHE_MAX = 48;

  const ICON = {
    play: '<path d="M8 5.14v13.72a1 1 0 0 0 1.53.85l10.72-6.86a1 1 0 0 0 0-1.7L9.53 4.29A1 1 0 0 0 8 5.14z"/>',
    pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/>',
    volMax: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    volLow: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    volMute: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    pip: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="11" y="10" width="8" height="6" rx="1"/>',
    fsEnter: '<path d="M4 9V4h5v2H6v3H4zm11-5h5v5h-2V6h-3V4zM4 15h2v3h3v2H4v-5zm14 0h2v5h-5v-2h3v-3z"/>',
    fsExit: '<path d="M9 4v3H6v2H4V4h5zm6 0h5v5h-2V6h-3V4zM4 15h2v3h3v2H4v-5zm14 0h2v5h-5v-2h3v-3z"/>',
    saveOn: '<path d="M5 3h11l3 3v15H5V3zm2 2v5h8V5H7zm-1 8v6h10v-6H6zm7.5 1.2a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z"/>',
    saveOff:
      '<path d="M5 3h11l3 3v15H5V3zm2 2v5h8V5H7zm-1 8v6h10v-6H6zm7.5 1.2a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z" fill-opacity=".35"/><path d="M4.2 2.4 2.4 4.2l3 3-3 3 1.8 1.8 3-3 3 3 1.8-1.8-3-3 3-3-1.8-1.8-3 3-3-3z"/>',
    audio: '<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/>',
  };

  /* ================================================================== */
  /* small helpers                                                      */
  /* ================================================================== */

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  /**
   * A wheel event's delta means three different things depending on the device
   * and the browser: pixels from a mouse wheel (~100 per notch), lines from an
   * older Firefox (~3 per notch), or pages. A trackpad adds a fourth case - a
   * stream of very small deltas instead of discrete notches.
   *
   * Normalising all of that to a notional number of detents, kept fractional,
   * is what makes one flick of a wheel move the same amount on every device
   * while still letting a trackpad glide through the values. The clamp is a
   * guard, not a feel decision: it stops one absurd delta from jumping the
   * control across its whole range.
   */
  function detents(e) {
    const d = e.deltaY;
    const n = e.deltaMode === 1 ? d / 3 : e.deltaMode === 2 ? d : d / 100;
    // deltaY is positive when scrolling down, and scrolling down should lower a
    // control, so the sign is flipped here. Callers just add the result.
    return clamp(-n, -3, 3);
  }

  /**
   * Adds `amount` to a control, but only in whole `quantum` steps, carrying
   * whatever is left over to the next call.
   *
   * The carry is not an optimisation, it is the difference between working and
   * not working. A trackpad sends a stream of deltas far smaller than one step -
   * a nudge worth 0.004 of volume, say - and a control that simply rounds to
   * two decimals would land on exactly the value it started from, every time,
   * and never move. Holding the remainder lets a slow two-finger drag glide
   * through the values, while a real mouse wheel (one detent, several steps
   * over) behaves exactly as before.
   */
  /*
   * Shortcuts are matched on the physical key position, not on the character the
   * keyboard layout happens to produce. On a French AZERTY the key labelled Q
   * reports "a" and the key labelled A reports "q", so matching e.key alone
   * silently moves every shortcut to wherever the letters happen to live on the
   * layout in use - and on a Cyrillic or Greek layout, where no shortcut letter
   * is produced at all, nothing works. e.code is the position on the keyboard
   * and does not change with the layout.
   *
   * Physical key position -> the character it makes unshifted / shifted. The
   * shifted column is what lets <, > and ? work on layouts that do not put them
   * where a QWERTY user expects to find them.
   */
  const PUNCT_BY_CODE = {
    Comma: [',', '<'],
    Period: ['.', '>'],
    Slash: ['/', '?'],
    Semicolon: [';', ':'],
    Quote: ["'", '"'],
    BracketLeft: ['[', '{'],
    BracketRight: [']', '}'],
    Minus: ['-', '_'],
    Equal: ['=', '+'],
    Backslash: ['\\', '|'],
  };

  /**
   * The shortcut key an event stands for, judged by position, or null when the
   * position is not one this player uses. Callers then fall back to e.key, so a
   * layout that does print the letter still works from its own key.
   */
  function keyFromCode(e) {
    const c = e.code || '';
    if (/^Key[A-Z]$/.test(c)) return c.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(c)) return c.slice(5);
    if (/^Numpad[0-9]$/.test(c)) {
      // With NumLock off the keypad is a navigation cluster and e.key is the
      // honest answer, so leave those to the caller.
      return e.getModifierState && e.getModifierState('NumLock') ? c.slice(6) : null;
    }
    if (c === 'Space') return ' ';
    const p = PUNCT_BY_CODE[c];
    return p ? p[e.shiftKey ? 1 : 0] : null;
  }

  function stepped(current, carry, amount, quantum, lo, hi) {
    const pool = carry + amount;
    const steps = Math.round(pool / quantum);
    return {
      value: clamp(Math.round((current + steps * quantum) * 1000) / 1000, lo, hi),
      // Nothing affordable yet: keep the whole pool and change nothing.
      carry: steps === 0 ? pool : pool - steps * quantum,
    };
  }

  /*
 * chrome.storage in a content script can be missing altogether once the
 * extension context is torn down, and its methods reject on quota rather than
 * throwing. Both failure modes become a resolved promise: half of these calls
 * are fire-and-forget, and none of them is worth propagating.
 */
const store = {
    async get(keys) {
      try {
        return await chrome.storage.local.get(keys);
      } catch {
        return {};
      }
    },
    async set(obj) {
      try {
        await chrome.storage.local.set(obj);
      } catch {
        /* quota exceeded, or the context went away: the next write carries it */
      }
    },
    async remove(keys) {
      try {
        await chrome.storage.local.remove(keys);
      } catch {
        /* ignore */
      }
    },
  };

  function ask(type, extra) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(Object.assign({ type }, extra || {}), (resp) => {
          void chrome.runtime.lastError; // service worker may be starting up
          resolve(resp || null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  function svg(inner) {
    return `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor" aria-hidden="true">${inner}</svg>`;
  }

  function el(tag, className, html) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function fmt(seconds) {
    const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(sec).padStart(2, '0');
  }

  /**
   * A human-readable language name for an audio track's `language` tag, which
   * can be ISO 639-1 ("en"), ISO 639-2 ("eng") or a BCP 47 tag. DisplayNames
   * handles all three. Unknown/undetermined values are treated as absent: the
   * spec says "und", but Chrome reports it as "root", which is not a language
   * anyone wants to read in a menu.
   */
  const langNames = new Map();
  function languageName(code) {
    const tag = String(code || '').trim();
    if (!tag || /^(und|zxx|mul)$/i.test(tag)) return '';
    if (langNames.has(tag)) return langNames.get(tag);
    let name = tag.toUpperCase();
    try {
      const display = new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' });
      const guess = display.of(tag);
      if (guess && guess !== tag && guess !== 'root') name = guess;
    } catch {
      /* older engine: fall back to the raw tag */
    }
    langNames.set(tag, name);
    return name;
  }

  function debounce(fn, ms) {
    let t = 0;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
  }

  function waitForVideo(timeoutMs) {
    return new Promise((resolve) => {
      const found = document.querySelector('video');
      if (found) return resolve(found);

      let settled = false;
      const done = (v) => {
        if (settled) return;
        settled = true;
        obs.disconnect();
        clearTimeout(timer);
        resolve(v);
      };

      const obs = new MutationObserver(() => {
        const v = document.querySelector('video');
        if (v) done(v);
      });

      const timer = setTimeout(() => done(null), timeoutMs);

      const attach = () => {
        try {
          obs.observe(document.documentElement || document, { childList: true, subtree: true });
        } catch {
          /* document not ready yet, retry on DOMContentLoaded */
        }
      };

      if (document.documentElement) attach();
      else document.addEventListener('readystatechange', attach, { once: true });
    });
  }

  /* ================================================================== */
  /* boot                                                               */
  /* ================================================================== */

  (async function boot() {
    const settings = (await store.get('vpe:settings'))['vpe:settings'] || {};
    if (settings.enabled === false) return;

    const video = await waitForVideo(30000);
    if (!video) return;

    // Identity: file name + byte size, so a moved / re-uploaded file resumes.
    const fileName = ID.fileNameOf(PAGE_URL);
    let size = null;
    // Probe the untouched URL: signed URLs often need their token intact.
    const probe = await ask('vpe:probe', { url: PAGE_URL });
    if (probe && probe.ok) size = Number.isFinite(probe.size) ? probe.size : null;
    const key = ID.makeKey(fileName, size);

    const saved = (await store.get(key))[key] || null;

    const ui = buildUI(video);
    const saveIntervalMs = clamp(Number(settings.saveEverySec) || 15, 5, 300) * 1000;
    const controller = new Player(video, ui, { key, fileName, size, saved, settings, saveIntervalMs });

    controller.start();
  })();

  /* ================================================================== */
  /* DOM construction                                                   */
  /* ================================================================== */

  function buildUI(video) {
    document.documentElement.classList.add('vpe-page');

    // Chrome/Brave render their own control strip for bare video documents.
    for (const n of document.querySelectorAll('media-controls, #media-controls, .media-controls')) {
      n.remove();
    }

    const stage = el('div', 'vpe-stage');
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
      for (let node = stage; node && node !== document.body && node !== document.documentElement; node = node.parentNode) {
        const parent = node.parentNode;
        if (!parent) break;
        for (const child of parent.children) {
          if (child !== node) child.style.setProperty('display', 'none', 'important');
        }
      }
    };
    hideSiblings();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', hideSiblings, { once: true });
    }
    new MutationObserver(hideSiblings).observe(document.documentElement, { childList: true, subtree: true });

    video.removeAttribute('controls');
    video.setAttribute('playsinline', '');
    video.setAttribute('preload', 'metadata');
    video.setAttribute('tabindex', '-1');

    /* ---- centre play / pause badge ---- */
    const center = el('div', 'vpe-center', svg(ICON.play));
    center.setAttribute('role', 'button');
    center.setAttribute('aria-label', 'Play');

    /* ---- progress row ---- */
    const seek = el('div', 'vpe-seek', null);
    seek.setAttribute('role', 'slider');
    seek.setAttribute('aria-label', 'Seek');
    seek.setAttribute('tabindex', '0');

    const buffered = el('div', 'vpe-buf');
    const played = el('div', 'vpe-played');
    const knob = el('div', 'vpe-knob');

    seek.append(buffered, played, knob);

    /* ---- hover preview: thumbnail + time ---- */
    const preview = el('div', 'vpe-preview');
    // A canvas rather than a background-image data URL: when the media comes
    // from another host (a redirect to a CDN, say) the canvas is tainted and
    // toDataURL would throw, killing previews for the rest of the session.
    // Painting a tainted canvas into the page is still fine.
    const previewThumb = el('canvas', 'vpe-thumb');
    previewThumb.width = THUMB_W;
    previewThumb.height = THUMB_H;
    previewThumb.style.height = '0px';
    preview.style.setProperty('--vpe-thumb-w', THUMB_W + 'px');
    const previewTime = el('div', 'vpe-prevtime', '0:00');
    preview.append(previewThumb, previewTime);

    /* ---- button row ---- */
    const row = el('div', 'vpe-row');

    const btnPlay = el('button', 'vpe-b vpe-btn-play', svg(ICON.play));
    btnPlay.title = 'Play / pause  (Space)';

    const btnBack = el('button', 'vpe-b vpe-chip', '&#8630;&nbsp;10');
    btnBack.title = 'Back 10 seconds  (J)';

    const btnFwd = el('button', 'vpe-b vpe-chip', '10&nbsp;&#8631;');
    btnFwd.title = 'Forward 10 seconds  (L)';

    const time = el('div', 'vpe-time', '0:00 / 0:00');

    const speedBtn = el('button', 'vpe-b vpe-speed', '1.0x');
    speedBtn.title = 'Playback speed  ( < / > , or scroll over this )';

    const speedDec = el('button', 'vpe-b vpe-chip vpe-speed-step vpe-speed-dec', '&minus;');
    speedDec.title = 'Slower by 0.1  ( < , or scroll down )';

    const speedInc = el('button', 'vpe-b vpe-chip vpe-speed-step vpe-speed-inc', '+');
    speedInc.title = 'Faster by 0.1  ( > , or scroll up )';

    /* Horizontal speed slider, revealed by the speed button. Values are in
       tenths (1..20) because range inputs step badly on fractions. */
    const speedPanel = el('div', 'vpe-speed-panel');
    speedPanel.hidden = true;

    const speedVal = el('div', 'vpe-speed-val', '1.0x');

    const speedSlider = el('input', 'vpe-speed-slider');
    speedSlider.type = 'range';
    speedSlider.min = '1';
    speedSlider.max = String(SPEEDS.length);
    speedSlider.step = '1';
    speedSlider.value = '10';
    speedSlider.setAttribute('aria-label', 'Playback speed');

    const speedScale = el('div', 'vpe-speed-scale');
    speedScale.append(el('span', null, '0.1x'), el('span', null, '2.0x'));

    speedPanel.append(speedVal, speedSlider, speedScale);

    const btnSave = el('button', 'vpe-b vpe-btn-save', svg(ICON.saveOn));
    btnSave.title = 'Saving position: on  (S)';

    /* Audio track picker. Hidden until the browser reports more than one
       selectable track; see syncAudio(). */
    const btnAudio = el('button', 'vpe-b vpe-btn-audio', svg(ICON.audio));
    btnAudio.title = 'Audio track';
    btnAudio.setAttribute('aria-haspopup', 'true');
    btnAudio.setAttribute('aria-expanded', 'false');

    const audioList = el('div', 'vpe-audio-list');
    audioList.setAttribute('role', 'menu');
    audioList.setAttribute('aria-label', 'Audio tracks');

    const audioPanel = el('div', 'vpe-audio-panel');
    audioPanel.hidden = true;
    audioPanel.append(audioList);

    const audioWrap = el('div', 'vpe-audio-wrap');
    audioWrap.hidden = true;
    audioWrap.append(btnAudio, audioPanel);

    const btnMute = el('button', 'vpe-b vpe-btn-mute', svg(ICON.volMax));
    btnMute.title = 'Mute  (M)';

    const volume = el('input', 'vpe-vol');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '1';
    volume.step = '0.01';
    volume.title = 'Volume  (up / down arrows, or scroll over this )';

    const btnPip = el('button', 'vpe-b vpe-btn-pip', svg(ICON.pip));
    btnPip.title = 'Picture in picture  (P)';

    const btnFs = el('button', 'vpe-b vpe-btn-fs', svg(ICON.fsEnter));
    btnFs.title = 'Fullscreen  (F)';

    const btnKeys = el('button', 'vpe-b vpe-btn-keys', '?');
    btnKeys.title = 'Keyboard shortcuts';

    const speedWrap = el('div', 'vpe-speed-wrap');
    speedWrap.append(speedDec, speedBtn, speedInc, speedPanel);

    row.append(
      btnPlay,
      btnBack,
      btnFwd,
      time,
      el('div', 'vpe-spacer'),
      speedWrap,
      btnSave,
      audioWrap,
      btnMute,
      volume,
      btnPip,
      btnFs,
      btnKeys
    );

    const bar = el('div', 'vpe-bar');
    bar.append(seek, row);

    /* ---- shortcuts sheet ---- */
    const keys = el('div', 'vpe-keys');
    keys.hidden = true;
    keys.innerHTML = [
      ['Space / K', 'Play / pause'],
      ['J / L', 'Back / forward 10s'],
      ['&larr; / &rarr;', 'Back / forward 5s'],
      ['&uarr; / &darr;', 'Volume up / down'],
      ['M', 'Mute'],
      ['A', 'Cycle audio track'],
      ['S', 'Turn position saving on / off'],
      ['F', 'Fullscreen'],
      ['P', 'Picture in picture'],
      ['&lt; / &gt;', 'Slower / faster'],
      [', / .', 'Step one frame'],
      ['0 - 9', 'Jump to 0% - 90%'],
      ['Home / End', 'Start / end'],
      ['?', 'This list'],
    ]
      .map(([k, d]) => `<div class="vpe-keyrow"><kbd>${k}</kbd><span>${d}</span></div>`)
      .join('');

    const note = el('div', 'vpe-note');
    note.hidden = true;

    const ui = el('div', 'vpe-ui');
    ui.append(center, preview, bar, keys, note);
    stage.appendChild(ui);

    return {
      stage,
      ui,
      center,
      seek,
      buffered,
      played,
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
      volume,
      keys,
      note,
    };
  }

  /* ================================================================== */
  /* player                                                             */
  /* ================================================================== */

  class Player {
    constructor(video, ui, opts) {
      this.v = video;
      this.ui = ui;
      this.key = opts.key;
      this.fileName = opts.fileName;
      this.size = opts.size;
      this.saved = opts.saved;
      this.settings = opts.settings || {};
      this.settingsChain = Promise.resolve();
      // Held on the instance rather than read back off settings, so the toggle
      // keeps working while a settings write is still in flight.
      this.savePositions = this.settings.savePositions !== false;
      this.saveEveryMs = opts.saveIntervalMs;
      // Preferred audio language, carried between videos. Empty means "leave
      // whatever the browser picked".
      this.audioLanguage = String(this.settings.audioLanguage || '').toLowerCase();
      this.audioPrefApplied = false;
      this.audioBound = false;

      this.dragging = false;
      this.suppressSeekPaint = false;
      this.idleTimer = 0;
      this.pointerNear = false;
      this.zoneTop = null;
      this.seekTop = 0;
      this.seekBottom = 0;
      this.lastPointer = null;

      // Wheel remainders, see stepped(). Both start at zero and stay under one
      // quantum unless a change is due.
      this.volCarry = 0;
      this.rateCarry = 0;

      this.thumbCache = new Map();
      this.thumbVideo = null;
      this.thumbPending = null;
      this.thumbInflight = null;
      this.thumbFetches = 0;
      this.previewT = 0;

      this.savePosition = debounce(() => this.persist(), 400);
      this.pushSettings = debounce(() => this.persistSettings(), 600);
    }

    /* ---------------- lifecycle ---------------- */

    start() {
      const v = this.v;

      // Audio stays at its original pitch when the rate is slowed down.
      if ('preservesPitch' in v) v.preservesPitch = true;
      if ('webkitPreservesPitch' in v) v.webkitPreservesPitch = true;

      this.applyVolumeFromSettings();
      this.applySpeedFromSettings();
      this.paintAll();
      this.bind();
      this.startSaveTimer();

      v.addEventListener(
        'loadedmetadata',
        () => {
          this.restore();
          this.bindAudioTracks();
          this.syncAudio(true);
          this.paintAll();
        },
        { once: true }
      );

      // If metadata already arrived before we wired up (cached file).
      if (v.readyState >= 1) {
        this.restore();
        this.bindAudioTracks();
        this.syncAudio(true);
        this.paintAll();
      }
    }

    bind() {
      const v = this.v;
      const ui = this.ui;

      /* --- transport --- */
      ui.btnPlay.addEventListener('click', (e) => {
        e.stopPropagation();
        this.togglePlay();
      });
      ui.center.addEventListener('click', (e) => {
        e.stopPropagation();
        this.togglePlay();
      });
      ui.btnBack.addEventListener('click', (e) => {
        e.stopPropagation();
        this.skip(-SKIP_STEP);
      });
      ui.btnFwd.addEventListener('click', (e) => {
        e.stopPropagation();
        this.skip(SKIP_STEP);
      });

      // NB: deliberately no click handler on the <video> itself. Clicks on the
      // picture are handled once, on the stage, otherwise every click toggles
      // play/pause twice and appears to do nothing.
      v.addEventListener('play', () => {
        this.paintPlayState();
        this.wake();
      });
      v.addEventListener('pause', () => {
        this.paintPlayState();
        this.wake();
        this.persist();
      });
      v.addEventListener('ended', () => {
        this.paintPlayState();
        this.wake();
        this.forget(); // finished: drop the resume point
      });

      /* --- seek bar --- */
      ui.seek.addEventListener('pointerdown', (e) => {
        if (this.duration() <= 0) return;
        this.dragging = true;
        ui.seek.classList.add('vpe-dragging');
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
      ui.seek.addEventListener('pointermove', (e) => {
        if (this.duration() <= 0) return;
        this.paintSeek(e.clientX, this.dragging);
      });
      ui.seek.addEventListener('pointerleave', () => {
        this.hidePreview();
        if (!this.dragging) this.paintTime();
      });
      const endDrag = (e) => {
        if (!this.dragging) return;
        this.dragging = false;
        ui.seek.classList.remove('vpe-dragging');
        this.paintChrome();
        try {
          ui.seek.releasePointerCapture(e.pointerId);
        } catch {
          /* pointer already released */
        }
        this.seekTo(this.timeFromX(e.clientX));
        this.savePosition();
      };
      ui.seek.addEventListener('pointerup', endDrag);
      ui.seek.addEventListener('pointercancel', endDrag);
      ui.seek.addEventListener('pointerenter', () => this.wake());
      ui.seek.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') {
          this.skip(-SEEK_STEP);
          e.preventDefault();
        } else if (e.key === 'ArrowRight') {
          this.skip(SEEK_STEP);
          e.preventDefault();
        }
      });

      /* --- progress / buffering --- */
      v.addEventListener('timeupdate', () => this.paintTime());
      v.addEventListener('progress', () => this.paintBuffered());
      v.addEventListener('durationchange', () => this.paintAll());
      v.addEventListener('seeking', () => this.paintTime());
      v.addEventListener('seeked', () => {
        this.paintTime();
        this.savePosition();
      });
      v.addEventListener('ratechange', () => {
        this.paintSpeed();
        this.pushSettings();
      });
      v.addEventListener('waiting', () => this.ui.bar.classList.add('vpe-stalled'));
      v.addEventListener('playing', () => this.ui.bar.classList.remove('vpe-stalled'));

      /* --- volume --- */
      ui.volume.addEventListener('input', () => {
        const val = Number(ui.volume.value);
        v.volume = val;
        if (val > 0 && v.muted) v.muted = false;
        this.paintVolume();
        this.pushSettings();
      });
      ui.btnMute.addEventListener('click', (e) => {
        e.stopPropagation();
        v.muted = !v.muted;
        this.paintVolume();
        this.pushSettings();
      });
      v.addEventListener('volumechange', () => {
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
        'wheel',
        (e) => {
          e.preventDefault();
          this.nudgeSpeedBy(detents(e));
        },
        { passive: false }
      );

      // The volume slider cannot be bound the same way. It is a 4px strip, and
      // a wheel aimed at it is delivered to the button row behind it rather
      // than to the input - so a listener on the input would never fire. It is
      // also a miserable thing to aim at by hand. So the row takes the wheel
      // and works out the target from the pointer position, testing a band as
      // tall as the whole row: the strip stays exactly as thin as it looks,
      // while the scroll target becomes the full height of the button row.
      ui.row.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault(); // the bar is a fixed overlay; never scroll past it
          if (this.pointerOverControl(e, ui.volume)) this.nudgeVolume(detents(e));
        },
        { passive: false }
      );

      /* --- speed --- */
      ui.btnSpeed.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleSpeedPanel();
      });
      ui.btnSpeedDec.addEventListener('click', (e) => {
        e.stopPropagation();
        this.nudgeSpeed(-1);
      });
      ui.btnSpeedInc.addEventListener('click', (e) => {
        e.stopPropagation();
        this.nudgeSpeed(1);
      });
      ui.speedSlider.addEventListener('input', () => {
        this.setSpeed(Number(ui.speedSlider.value) / 10);
      });
      // A drag on the slider must not be mistaken for a click on the picture.
      for (const evt of ['pointerdown', 'pointerup', 'click']) {
        ui.speedPanel.addEventListener(evt, (e) => e.stopPropagation());
      }

      /* --- position saving --- */
      ui.btnSave.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleSaving();
      });

      /* --- audio track --- */
      ui.btnAudio.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleAudioPanel();
      });
      // A drag on the panel must not fall through to the picture.
      for (const evt of ['pointerdown', 'pointerup', 'click']) {
        ui.audioPanel.addEventListener(evt, (e) => e.stopPropagation());
      }
      this.bindAudioTracks();

      /* --- picture in picture / fullscreen --- */
      if (!document.pictureInPictureEnabled || typeof v.requestPictureInPicture !== 'function') {
        ui.btnPip.remove();
      } else {
        v.removeAttribute('disablepictureinpicture');
        ui.btnPip.addEventListener('click', (e) => {
          e.stopPropagation();
          this.togglePip();
        });
        document.addEventListener('enterpictureinpicture', () => ui.bar.classList.add('vpe-pip-on'));
        document.addEventListener('leavepictureinpicture', () => ui.bar.classList.remove('vpe-pip-on'));
      }

      ui.btnFs.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleFullscreen();
      });
      document.addEventListener('fullscreenchange', () => {
        ui.btnFs.innerHTML = svg(document.fullscreenElement ? ICON.fsExit : ICON.fsEnter);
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

      ui.btnKeys.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleKeys();
      });

      /* --- click-to-play on the picture, double click = fullscreen --- */
      let clickTimer = 0;
      ui.stage.addEventListener('click', (e) => {
        if (e.target.closest('.vpe-bar') || e.target.closest('.vpe-keys')) return;
        clearTimeout(clickTimer);
        clickTimer = setTimeout(() => this.togglePlay(), 220);
      });
      ui.stage.addEventListener('dblclick', (e) => {
        if (e.target.closest('.vpe-bar') || e.target.closest('.vpe-keys')) return;
        clearTimeout(clickTimer);
        this.toggleFullscreen();
      });

      /* --- idle auto-hide --- */
      for (const evt of ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'focusin', 'wheel']) {
        ui.stage.addEventListener(evt, () => this.wake(), { passive: true });
      }

      /* --- reveal the controls only near the bottom --- */
      const track = (e) => {
        this.lastPointer = { x: e.clientX, y: e.clientY };
        this.setPointerNearControls(e.clientY >= this.zoneTop);
      };
      // pointermove covers a mouse; pointerdown is what a tap or a touch
      // produces, and there is no hover to rely on there.
      ui.stage.addEventListener('pointermove', track, { passive: true });
      ui.stage.addEventListener('pointerdown', track, { passive: true });
      // On the stage, not on .vpe-ui: .vpe-ui is pointer-events: none and so
      // never sees a pointerleave at all.
      ui.stage.addEventListener(
        'pointerleave',
        () => {
          this.setPointerNearControls(false);
          this.scheduleIdleHide();
        },
        { passive: true }
      );
      window.addEventListener('resize', () => this.measureZone(), { passive: true });

      /* --- close the speed slider on outside click --- */
      document.addEventListener('pointerdown', (e) => {
        // The target is not always an Element: a pointerdown dispatched at the
        // document itself, or delivered while a capture is being released,
        // arrives with a target that has no closest(). Without this guard the
        // handler throws and the panel never closes.
        const t = e.target instanceof Element ? e.target : null;
        if (this.ui.speedPanel.hidden === false && !(t && t.closest('.vpe-speed-wrap'))) {
          this.closeSpeedPanel();
        }
        if (this.ui.audioPanel.hidden === false && !(t && t.closest('.vpe-audio-wrap'))) {
          this.closeAudioPanel();
        }
      });

      /* --- global shortcuts --- */
      window.addEventListener('keydown', (e) => this.onKey(e), true);

      /* --- save triggers --- */
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.persist();
      });
      window.addEventListener('pagehide', () => this.persist());
      window.addEventListener('beforeunload', () => this.persist());
    }

    startSaveTimer() {
      // "save every N seconds" while actually playing.
      setInterval(() => {
        if (!this.v.paused && !this.v.ended) this.persist();
      }, this.saveEveryMs);
    }

    /* ---------------- resume ---------------- */

    shouldResume() {
      const rec = this.saved;
      if (!rec || !Number.isFinite(rec.t) || rec.t < MIN_RESUME_SEC) return null;

      const live = this.duration();
      const total = Number.isFinite(live) && live > 0 ? live : rec.d;
      if (Number.isFinite(total) && total > 0 && rec.t >= total - TAIL_SEC) return null; // already watched

      return rec.t;
    }

    restore() {
      const at = this.shouldResume();
      if (at == null) return;
      try {
        this.v.currentTime = at;
        this.showNote('Resumed at ' + fmt(at));
      } catch {
        /* server without range support: stay at 0 */
      }
    }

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
          d: Number.isFinite(d) && d > 0 ? d : (this.saved && this.saved.d) || 0,
          name: this.fileName,
          size: this.size,
          url: ID.cleanUrl(PAGE_URL),
          at: Date.now(),
        },
      });
    }

    forget() {
      this.saved = null;
      store.remove(this.key);
    }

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
          const got = await store.get('vpe:settings');
          const s = Object.assign({}, got['vpe:settings'] || {});
          s.speed = Math.round(v.playbackRate * 100) / 100;
          s.volume = Math.round(v.volume * 100) / 100;
          s.muted = !!v.muted;
          // Position saving is toggled from the control bar and nothing else
          // writes it, so carry the in-memory value over. Without this the read
          // above would hand back a stale copy and quietly undo the toggle.
          s.savePositions = this.savePositions !== false;
          // Remembered audio language, like savePositions, is only written by
          // the control bar, so carry the in-memory value over the stale read.
          s.audioLanguage = this.audioLanguage || '';
          this.settings = s;
          await store.set({ 'vpe:settings': s });
        })
        .catch(() => {
          /* keep the chain usable; the next write carries the current values */
        });
    }

    /* ---------------- playback ---------------- */

    duration() {
      const d = this.v.duration;
      return Number.isFinite(d) && d > 0 ? d : 0;
    }

    togglePlay() {
      const v = this.v;
      this.wake();
      if (v.paused || v.ended) {
        if (v.ended) this.seekTo(0);
        const p = v.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } else {
        v.pause();
      }
    }

    seekTo(t) {
      const d = this.duration();
      const target = d > 0 ? clamp(t, 0, d - 0.05) : Math.max(0, t);
      try {
        this.v.currentTime = target;
      } catch {
        /* ignore servers that cannot seek */
      }
      this.paintTime();
    }

    skip(delta) {
      this.seekTo(this.v.currentTime + delta);
      this.savePosition();
    }

    stepFrame(dir) {
      this.v.pause();
      this.seekTo(this.v.currentTime + dir * FRAME_STEP);
      this.savePosition();
    }

    jumpRatio(ratio) {
      const d = this.duration();
      if (d > 0) this.seekTo(d * ratio);
    }

    nudgeSpeed(dir) {
      const idx = SPEEDS.indexOf(Math.round(this.v.playbackRate * 100) / 100);
      const cur = idx === -1 ? SPEEDS.length - 1 : idx;
      const next = clamp(cur + dir, 0, SPEEDS.length - 1);
      if (next === cur) return;
      this.setSpeed(SPEEDS[next]);
    }

    /**
     * Volume by a (possibly fractional) number of wheel detents. Clearing the
     * mute first means scrolling up from a muted player brings the sound back
     * rather than staying silent at a non-zero volume.
     */
    nudgeVolume(notches) {
      const v = this.v;
      v.muted = false;
      const r = stepped(v.volume, this.volCarry, notches * VOLUME_WHEEL_STEP, 0.01, 0, 1);
      this.volCarry = r.carry;
      v.volume = r.value;
      // Painted even when the number did not move: clearing the mute above is
      // itself a visible change, and assigning the same volume raises no event.
      this.paintVolume();
      this.pushSettings();
    }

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
    }

    /** Speed by a (possibly fractional) number of wheel detents. */
    nudgeSpeedBy(notches) {
      const cur = this.v.playbackRate;
      const r = stepped(
        cur,
        this.rateCarry,
        notches * SPEED_WHEEL_STEP,
        0.1,
        SPEEDS[0],
        SPEEDS[SPEEDS.length - 1]
      );
      this.rateCarry = r.carry;
      if (r.value === cur) return;
      // Set directly rather than through setSpeed, which clears the carry.
      this.v.playbackRate = r.value;
      this.paintSpeed();
      this.pushSettings();
    }

    setSpeed(value) {
      // The rate is now exact, so any half-finished wheel movement is stale.
      this.rateCarry = 0;
      this.v.playbackRate = clamp(Math.round(value * 10) / 10, SPEEDS[0], SPEEDS[SPEEDS.length - 1]);
      this.paintSpeed();
      this.pushSettings();
    }

    async togglePip() {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await this.v.requestPictureInPicture();
      } catch {
        /* denied or unsupported for this file */
      }
    }

    toggleFullscreen() {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else this.ui.stage.requestFullscreen().catch(() => {});
    }

    /* ---------------- speed slider ---------------- */

    toggleSpeedPanel() {
      const open = this.ui.speedPanel.hidden;
      this.ui.speedPanel.hidden = !open;
      this.ui.btnSpeed.classList.toggle('vpe-on', open);
      if (open) {
        this.closeAudioPanel();
        // The panel hangs off the speed button, so lift it by however far the
        // button sits below the top of the bar. That keeps it clear of the
        // seek bar instead of clipping its lower edge.
        const wrap = this.ui.speedWrap.getBoundingClientRect();
        const bar = this.ui.bar.getBoundingClientRect();
        this.ui.speedPanel.style.setProperty('--vpe-speed-lift', Math.max(0, Math.round(wrap.top - bar.top)) + 'px');
        this.paintSpeed();
      }
      this.paintChrome();
      this.scheduleIdleHide();
    }

    closeSpeedPanel() {
      this.ui.speedPanel.hidden = true;
      this.ui.btnSpeed.classList.remove('vpe-on');
      this.paintChrome();
    }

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
    }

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
      list.addEventListener('addtrack', () => this.syncAudio(false));
      list.addEventListener('removetrack', () => this.syncAudio(false));
      list.addEventListener('change', () => this.paintAudio());
      this.syncAudio(false);
    }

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
    }

    /** Select the remembered language when the file has it; otherwise default. */
    applyAudioPreference(tracks) {
      if (tracks.length === 0) return;
      const wanted = this.audioLanguage;
      const match = wanted
        ? tracks.findIndex((t) => String(t.language || '').toLowerCase() === wanted)
        : -1;
      if (match !== -1) {
        this.enableAudioTrack(tracks, match);
        return;
      }
      // Keep whatever the browser chose. Only a file with no enabled track
      // needs a nudge, or it would be silent.
      if (!tracks.some((t) => t.enabled)) this.enableAudioTrack(tracks, 0);
    }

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
    }

    /** Human name and optional secondary label for one track. */
    audioTrackParts(track, index) {
      const lang = languageName(track && track.language);
      const label = String((track && track.label) || '').trim();
      // "SoundHandler" is Chrome's handler name, not a description of the
      // soundtrack; never show it as if it were one.
      const junk = !label || /^(soundhandler|sound handler|audio|sound|track|main|default|\d+)$/i.test(label);
      return {
        name: lang || (!junk ? label : 'Track ' + (index + 1)),
        sub: lang && !junk && label.toLowerCase() !== lang.toLowerCase() ? label : '',
      };
    }

    paintAudio(tracks = this.audioTracks()) {
      const multi = tracks.length > 1;
      this.ui.audioWrap.hidden = !multi;
      if (!multi) {
        this.closeAudioPanel();
        return;
      }

      const currentIndex = Math.max(0, tracks.findIndex((t) => t.enabled));
      const current = tracks[currentIndex];
      const title = this.audioTrackParts(current, currentIndex).name;
      this.ui.btnAudio.title = 'Audio track: ' + title;

      this.ui.audioList.textContent = '';
      tracks.forEach((track, i) => {
        const parts = this.audioTrackParts(track, i);
        const active = i === currentIndex;
        const item = el('button', 'vpe-audio-item' + (active ? ' vpe-active' : ''));
        item.type = 'button';
        item.setAttribute('role', 'menuitemradio');
        item.setAttribute('aria-checked', active ? 'true' : 'false');
        item.title = parts.name;

        const check = el('span', 'vpe-audio-check', '&#10003;');
        const name = el('span', 'vpe-audio-name');
        name.textContent = parts.name;
        if (parts.sub) {
          const sub = el('span', 'vpe-audio-sub');
          sub.textContent = parts.sub;
          name.append(sub);
        }
        item.append(check, name);
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectAudioTrack(i);
        });
        this.ui.audioList.append(item);
      });
    }

    toggleAudioPanel() {
      const tracks = this.audioTracks();
      if (tracks.length < 2) return;
      const open = this.ui.audioPanel.hidden;
      this.ui.audioPanel.hidden = !open;
      this.ui.btnAudio.classList.toggle('vpe-on', open);
      this.ui.btnAudio.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        this.closeSpeedPanel();
        // The panel sits above the whole bar, clear of the seek strip, exactly
        // like the speed panel.
        const wrap = this.ui.audioWrap.getBoundingClientRect();
        const bar = this.ui.bar.getBoundingClientRect();
        this.ui.audioPanel.style.setProperty(
          '--vpe-audio-lift',
          Math.max(0, Math.round(wrap.top - bar.top)) + 'px'
        );
        this.paintAudio(tracks);
      }
      this.paintChrome();
      this.scheduleIdleHide();
    }

    closeAudioPanel() {
      if (this.ui.audioPanel.hidden) return;
      this.ui.audioPanel.hidden = true;
      this.ui.btnAudio.classList.remove('vpe-on');
      this.ui.btnAudio.setAttribute('aria-expanded', 'false');
      this.paintChrome();
    }

    selectAudioTrack(index) {
      const tracks = this.audioTracks();
      const track = tracks[index];
      if (!track) return;
      this.audioPrefApplied = true;
      this.enableAudioTrack(tracks, index);
      // Remember a real language tag, not the per-file track id. A video with
      // "eng"/"spa" tracks then reopens in the language last chosen, which is
      // the useful half of the choice; a file without tags keeps its default.
      this.audioLanguage = String(track.language || '').toLowerCase();
      this.paintAudio(tracks);
      this.closeAudioPanel();
      this.pushSettings();
      this.showNote('Audio: ' + this.audioTrackParts(track, index).name);
    }

    cycleAudio() {
      const tracks = this.audioTracks();
      if (tracks.length < 2) return false;
      const cur = tracks.findIndex((t) => t.enabled);
      const next = (cur + 1) % tracks.length;
      this.selectAudioTrack(next);
      return true;
    }

    /* ---------------- position saving ---------------- */

    savingEnabled() {
      return this.savePositions !== false;
    }

    toggleSaving() {
      this.savePositions = !this.savingEnabled();
      this.paintSave();
      this.persistSettings();
      this.showNote(this.savePositions ? 'Position saving on' : 'Position saving off');
    }

    toggleKeys() {
      const open = this.ui.keys.hidden;
      this.ui.keys.hidden = !open;
      this.ui.btnKeys.classList.toggle('vpe-on', open);
      this.paintChrome();
      this.scheduleIdleHide();
    }

    /* ---------------- painting ---------------- */

    paintAll() {
      this.paintTime();
      this.paintBuffered();
      this.paintPlayState();
      this.paintVolume();
      this.paintSpeed();
      this.paintSave();
      this.syncAudio(false);
      // Re-measured here as well as on resize: the strips are cached, and this
      // is where the layout has just settled after the UI was built.
      this.measureZone();
      this.paintChrome();
    }

    paintTime() {
      const d = this.duration();
      const t = this.v.currentTime;
      this.ui.time.textContent = fmt(t) + ' / ' + (d > 0 ? fmt(d) : '--:--');
      this.ui.seek.setAttribute('aria-valuemin', '0');
      this.ui.seek.setAttribute('aria-valuemax', String(Math.round(d)));
      this.ui.seek.setAttribute('aria-valuenow', String(Math.round(t)));
      this.ui.seek.setAttribute('aria-valuetext', fmt(t));

      if (this.dragging) return;
      const pct = d > 0 ? clamp((t / d) * 100, 0, 100) : 0;
      this.ui.played.style.width = pct + '%';
      this.ui.knob.style.left = pct + '%';
    }

    timeFromX(clientX) {
      const r = this.ui.seek.getBoundingClientRect();
      const ratio = clamp((clientX - r.left) / Math.max(1, r.width), 0, 1);
      return ratio * this.duration();
    }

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
        this.ui.played.style.width = pct + '%';
        this.ui.knob.style.left = pct + '%';
      }
      this.showPreview(clientX, t);
    }

    showPreview(clientX, t) {
      const box = this.ui.preview;
      box.classList.add('vpe-visible');
      this.ui.previewTime.textContent = fmt(t);
      this.previewT = t;

      // Keep the box inside the stage, and park it just above the seek bar.
      const stageRect = this.ui.stage.getBoundingClientRect();
      const seekRect = this.ui.seek.getBoundingClientRect();
      const halfWidth = box.offsetWidth / 2 || THUMB_W / 2 + 4;
      const x = clamp(clientX - stageRect.left, halfWidth + 4, stageRect.width - halfWidth - 4);
      box.style.left = x + 'px';
      box.style.bottom = Math.max(8, stageRect.bottom - seekRect.top + 6) + 'px';

      this.requestThumb(t);
    }

    hidePreview() {
      this.ui.preview.classList.remove('vpe-visible');
      this.clearThumb();
    }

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
    thumbStep() {
      const d = this.duration();
      return d > 0 ? Math.max(2, Math.ceil(d / 40)) : 5; // ~40 grabs per video
    }

    thumbKey(t) {
      const step = this.thumbStep();
      return clamp(Math.round(t / step) * step, 0, Math.max(0, this.duration() - 0.1));
    }

    bufferedAt(media, t) {
      const b = media.buffered;
      for (let i = 0; i < b.length; i++) {
        if (t >= b.start(i) && t <= b.end(i)) return true;
      }
      return false;
    }

    ensureThumbVideo() {
      if (this.thumbVideo) return this.thumbVideo;
      const src = this.v.currentSrc || this.v.src;
      if (!src) return null;

      // This element only decodes frames, it must never be heard. Muting is
      // enforced rather than merely set: the handler puts it straight back if
      // anything unmutes it or it ever starts playing, and the attribute is
      // present so the state survives a src change.
      const t = document.createElement('video');
      t.setAttribute('muted', '');
      t.muted = true;
      t.defaultMuted = true;
      t.volume = 0;
      t.controls = false;
      t.autoplay = false;
      t.disableRemotePlayback = true;
      t.setAttribute('playsinline', '');
      t.setAttribute('preload', 'auto');
      t.setAttribute('aria-hidden', 'true');
      t.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';

      t.addEventListener('volumechange', () => {
        if (!t.muted || t.volume !== 0) {
          t.muted = true;
          t.volume = 0;
        }
      });
      // Decoding happens by seeking while paused, so any play() is a bug.
      t.addEventListener('play', () => t.pause());

      t.src = src;
      this.ui.stage.appendChild(t);
      this.thumbVideo = t;
      return t;
    }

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
    }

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
      else tv.addEventListener('loadedmetadata', seek, { once: true });
      if (!free) this.thumbFetches++;

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        tv.removeEventListener('seeked', onSeeked);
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

      tv.addEventListener('seeked', onSeeked);
    }

    finishThumb() {
      this.thumbInflight = null;
      const next = this.thumbPending;
      this.thumbPending = null;
      if (next != null && !this.thumbCache.has(next)) this.grabAt(next);
    }

    storeThumb(tv, t) {
      const W = THUMB_W;
      // The window of acceptable shapes, scaled with W rather than written as
      // fixed pixels, so changing the preview width cannot leave a tall video
      // clipped or a very wide one blown up past its own resolution.
      const H = clamp(
        Math.round((W * tv.videoHeight) / tv.videoWidth),
        Math.round(W * 0.425),
        Math.round(W * 1.125)
      );

      // Handed to the preview as a canvas rather than a data URL: a redirect to
      // another host taints the canvas, and toDataURL would then throw and
      // disable previews for the rest of the session. Drawing a tainted canvas
      // into the page is still perfectly legal.
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      canvas.getContext('2d').drawImage(tv, 0, 0, W, H);

      const entry = { canvas, h: H };
      this.thumbCache.set(t, entry);
      if (this.thumbCache.size > THUMB_CACHE_MAX) {
        this.thumbCache.delete(this.thumbCache.keys().next().value);
      }

      // The pointer may have moved on while this frame was being decoded.
      if (this.thumbKey(this.previewT) === t) this.paintThumb(entry);
    }

    paintThumb(entry) {
      const c = this.ui.previewThumb;
      if (c.width !== entry.canvas.width || c.height !== entry.canvas.height) {
        c.width = entry.canvas.width;
        c.height = entry.canvas.height;
      }
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(entry.canvas, 0, 0);
      c.style.height = entry.h + 'px';
    }

    clearThumb() {
      const c = this.ui.previewThumb;
      c.style.height = '0px'; // collapses to just the timestamp
      c.getContext('2d').clearRect(0, 0, c.width, c.height);
    }

    paintBuffered() {
      const d = this.duration();
      const ranges = this.v.buffered;
      if (d <= 0 || !ranges || ranges.length === 0) {
        this.ui.buffered.innerHTML = '';
        return;
      }
      const parts = [];
      for (let i = 0; i < ranges.length; i++) {
        const s = ranges.start(i);
        const e = ranges.end(i);
        if (!(e > s)) continue;
        parts.push(
          `<i style="left:${((s / d) * 100).toFixed(3)}%;width:${(((e - s) / d) * 100).toFixed(3)}%"></i>`
        );
      }
      this.ui.buffered.innerHTML = parts.join('');
    }

    paintPlayState() {
      const playing = !this.v.paused && !this.v.ended;
      this.ui.btnPlay.innerHTML = svg(playing ? ICON.pause : ICON.play);
      this.ui.center.innerHTML = svg(playing ? ICON.pause : ICON.play);
      this.ui.stage.classList.toggle('vpe-playing', playing);
      this.ui.center.hidden = playing;
      this.scheduleIdleHide();
    }

    paintVolume() {
      const v = this.v;
      const muted = v.muted || v.volume === 0;
      this.ui.btnMute.innerHTML = svg(muted ? ICON.volMute : v.volume > 0.5 ? ICON.volMax : ICON.volLow);
      if (document.activeElement !== this.ui.volume) this.ui.volume.value = String(muted ? 0 : v.volume);
      this.ui.volume.classList.toggle('vpe-off', muted);
    }

    paintSpeed() {
      const rate = Math.round(this.v.playbackRate * 100) / 100;
      const tenths = clamp(Math.round(rate * 10), 1, SPEEDS.length);
      this.ui.btnSpeed.textContent = rate.toFixed(1) + 'x';
      this.ui.btnSpeed.classList.toggle('vpe-off', tenths !== 10);
      this.ui.speedVal.textContent = rate.toFixed(1) + 'x';
      // Paint the filled part of the track up to the current rate.
      this.ui.speedSlider.style.setProperty(
        '--vpe-fill',
        ((tenths - 1) / (SPEEDS.length - 1)) * 100 + '%'
      );
      // Keep the slider in step with the rate however it was changed, but never
      // fight the pointer while it is being dragged.
      if (document.activeElement !== this.ui.speedSlider) {
        this.ui.speedSlider.value = String(tenths);
      }
    }

    paintSave() {
      const on = this.savingEnabled();
      this.ui.btnSave.innerHTML = svg(on ? ICON.saveOn : ICON.saveOff);
      this.ui.btnSave.classList.toggle('vpe-off', !on);
      this.ui.btnSave.title = on ? 'Saving position: on  (S)' : 'Saving position: off  (S)';
      this.ui.btnSave.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    showNote(text) {
      const note = this.ui.note;
      note.textContent = text;
      note.hidden = false;
      note.classList.add('vpe-visible');
      clearTimeout(this.noteTimer);
      this.noteTimer = setTimeout(() => {
        note.classList.remove('vpe-visible');
        setTimeout(() => {
          note.hidden = true;
        }, 400);
      }, 2400);
    }

    /* ---------------- idle ---------------- */

    /**
     * How far the tucked slide has carried the bar right now. The rects below
     * include it, so they have to have it taken back out or every measurement
     * depends on where the slide happens to be in its animation.
     */
    barShift() {
      const t = getComputedStyle(this.ui.bar).transform;
      return t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0;
    }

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
    }

    setPointerNearControls(near) {
      if (this.pointerNear === near) return;
      this.pointerNear = near;
      this.paintChrome();
      // While tucked the bar is pointer-events: none, so the seek bar never saw
      // the pointer arrive and the first hover after it appeared produced no
      // preview. Re-apply that hover here.
      if (near) this.resumeSeekHover();
      else this.hidePreview();
    }

    /** Put back the seek hover that the untouchable bar could not receive. */
    resumeSeekHover() {
      const p = this.lastPointer;
      if (!p || this.dragging || this.duration() <= 0) return;
      if (p.y < this.seekTop || p.y > this.seekBottom) return;
      this.showPreview(p.x, this.timeFromX(p.x));
    }

    /**
     * The controls are shown only while the pointer is down by the bar, so
     * moving the mouse across the picture leaves the screen clear. Dragging the
     * seek bar, the speed slider and the shortcut list all need them to stay
     * put regardless of where the pointer has wandered to.
     */
    paintChrome() {
      const show =
        this.pointerNear ||
        this.dragging ||
        this.ui.speedPanel.hidden === false ||
        this.ui.audioPanel.hidden === false ||
        this.ui.keys.hidden === false;
      this.ui.stage.classList.toggle('vpe-tucked', !show);
    }

    wake() {
      this.ui.stage.classList.remove('vpe-idle');
      this.scheduleIdleHide();
    }

    scheduleIdleHide() {
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        if (this.v.paused || this.v.ended) return; // always show while paused
        if (this.ui.speedPanel.hidden === false) return;
        if (this.ui.audioPanel.hidden === false) return;
        if (this.ui.keys.hidden === false) return;
        this.ui.stage.classList.add('vpe-idle');
      }, IDLE_HIDE_MS);
    }

    /* ---------------- keyboard ---------------- */

    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      // Focused controls keep their native key handling (arrows on the sliders).
      if (t === this.ui.volume || t === this.ui.seek || t === this.ui.speedSlider) return;

      const handled = () => {
        e.preventDefault();
        e.stopPropagation();
        this.wake();
      };

      // The character the layout produced goes first: when it prints the letter,
      // that is the key the user is reading.
      if (this.runShortcut(e.key, handled)) return;
      // Failing that, only a layout writing in another script - Cyrillic,
      // Greek, Arabic - leaves the physical position as anything to go on.
      // Deliberately not a fallback for every unmatched ASCII key: that would
      // turn Shift+1 ("!") into a jump to 10% of the video.
      if (/[^\x00-\x7F]/.test(e.key || '')) this.runShortcut(keyFromCode(e), handled);
    }

    /** Runs one shortcut key. Returns whether it was claimed. */
    runShortcut(k, handled) {
      const v = this.v;

      switch (k) {
        case ' ':
        case 'Spacebar':
        case 'k':
        case 'K':
          this.togglePlay();
          return handled();
        case 'j':
        case 'J':
          this.skip(-SKIP_STEP);
          return handled();
        case 'l':
        case 'L':
          this.skip(SKIP_STEP);
          return handled();
        case 'ArrowLeft':
          this.skip(-SEEK_STEP);
          return handled();
        case 'ArrowRight':
          this.skip(SEEK_STEP);
          return handled();
        case 'ArrowUp': {
          v.muted = false;
          v.volume = clamp(v.volume + 0.05, 0, 1);
          this.paintVolume();
          return handled();
        }
        case 'ArrowDown': {
          v.muted = false;
          v.volume = clamp(v.volume - 0.05, 0, 1);
          this.paintVolume();
          return handled();
        }
        case 'm':
        case 'M':
          v.muted = !v.muted;
          this.paintVolume();
          return handled();
        case 'a':
        case 'A':
          // Claim A only when there is something to switch; otherwise leave it
          // alone rather than swallowing a key the page might use.
          return this.cycleAudio() ? handled() : false;
        case 'f':
        case 'F':
          this.toggleFullscreen();
          return handled();
        case 'p':
        case 'P':
          this.togglePip();
          return handled();
        case '<':
          this.nudgeSpeed(-1);
          return handled();
        case '>':
          this.nudgeSpeed(1);
          return handled();
        case ',':
          this.stepFrame(-1);
          return handled();
        case '.':
          this.stepFrame(1);
          return handled();
        case 'Home':
          this.seekTo(0);
          this.savePosition();
          return handled();
        case 'End':
          if (this.duration() > 0) this.seekTo(this.duration() - 0.1);
          return handled();
        case '?':
        case '/':
          this.toggleKeys();
          return handled();
        case 's':
        case 'S':
          this.toggleSaving();
          return handled();
        case 'Escape':
          if (!this.ui.speedPanel.hidden) {
            this.closeSpeedPanel();
            return handled();
          }
          if (!this.ui.audioPanel.hidden) {
            this.closeAudioPanel();
            return handled();
          }
          if (!this.ui.keys.hidden) {
            this.toggleKeys();
            return handled();
          }
          return false; // leave Escape to the browser (exits fullscreen)
        default:
          if (/^[0-9]$/.test(k)) {
            this.jumpRatio(Number(k) / 10);
            this.savePosition();
            return handled();
          }
      }
      return false;
    }

    /* ---------------- settings ---------------- */

    applyVolumeFromSettings() {
      const s = this.settings || {};
      if (Number.isFinite(s.volume)) this.v.volume = clamp(s.volume, 0, 1);
      if (s.muted) this.v.muted = true;
    }

    applySpeedFromSettings() {
      const s = this.settings || {};
      const rate = Number(s.speed);
      this.v.playbackRate = Number.isFinite(rate) && rate >= 0.1 && rate <= 2 ? rate : 1;
    }
  }
})();
