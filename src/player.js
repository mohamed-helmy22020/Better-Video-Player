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
  const IDLE_HIDE_MS = 2600;

  const ICON = {
    play: '<path d="M8 5.14v13.72a1 1 0 0 0 1.53.85l10.72-6.86a1 1 0 0 0 0-1.7L9.53 4.29A1 1 0 0 0 8 5.14z"/>',
    pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/>',
    volMax: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    volLow: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    volMute: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    pip: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="11" y="10" width="8" height="6" rx="1"/>',
    fsEnter: '<path d="M4 9V4h5v2H6v3H4zm11-5h5v5h-2V6h-3V4zM4 15h2v3h3v2H4v-5zm14 0h2v5h-5v-2h3v-3z"/>',
    fsExit: '<path d="M9 4v3H6v2H4V4h5zm6 0h5v5h-2V6h-3V4zM4 15h2v3h3v2H4v-5zm14 0h2v5h-5v-2h3v-3z"/>',
  };

  /* ================================================================== */
  /* small helpers                                                      */
  /* ================================================================== */

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const store = {
    get(keys) {
      try {
        return chrome.storage.local.get(keys);
      } catch {
        return Promise.resolve({});
      }
    },
    set(obj) {
      try {
        return chrome.storage.local.set(obj);
      } catch {
        return Promise.resolve();
      }
    },
    remove(keys) {
      try {
        return chrome.storage.local.remove(keys);
      } catch {
        return Promise.resolve();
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
    if (!video.parentNode) document.documentElement.appendChild(stage);
    else video.parentNode.insertBefore(stage, video);
    stage.appendChild(video); // DOM move: playback is not interrupted

    // Hide everything else the media document rendered (title, controls...).
    const hideSiblings = () => {
      if (!document.body) return;
      for (const child of Array.from(document.body.children)) {
        if (child !== stage) child.style.setProperty('display', 'none', 'important');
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
    const previewThumb = el('div', 'vpe-thumb');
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
    speedBtn.title = 'Playback speed  ( < / > )';

    const speedMenu = el('div', 'vpe-speed-menu');
    speedMenu.setAttribute('role', 'menu');
    speedMenu.hidden = true;

    const btnMute = el('button', 'vpe-b vpe-btn-mute', svg(ICON.volMax));
    btnMute.title = 'Mute  (M)';

    const volume = el('input', 'vpe-vol');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '1';
    volume.step = '0.01';
    volume.title = 'Volume  (up / down arrows)';

    const btnPip = el('button', 'vpe-b vpe-btn-pip', svg(ICON.pip));
    btnPip.title = 'Picture in picture  (P)';

    const btnFs = el('button', 'vpe-b vpe-btn-fs', svg(ICON.fsEnter));
    btnFs.title = 'Fullscreen  (F)';

    const btnKeys = el('button', 'vpe-b vpe-btn-keys', '?');
    btnKeys.title = 'Keyboard shortcuts';

    const speedWrap = el('div', 'vpe-speed-wrap');
    speedWrap.append(speedBtn, speedMenu);

    row.append(btnPlay, btnBack, btnFwd, time, el('div', 'vpe-spacer'), speedWrap, btnMute, volume, btnPip, btnFs, btnKeys);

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
      speedMenu,
      volume,
      keys,
      note,
      speedItems: [],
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
      this.saveEveryMs = opts.saveIntervalMs;

      this.dragging = false;
      this.suppressSeekPaint = false;
      this.idleTimer = 0;

      this.thumbCache = new Map();
      this.thumbVideo = null;
      this.thumbPending = null;
      this.thumbInflight = null;
      this.thumbBroken = false;
      this.previewT = 0;

      this.savePosition = debounce(() => this.persist(), 400);
      this.pushSettings = debounce(() => this.persistSettings(), 600);
      this.buildSpeedMenu();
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
          this.paintAll();
          this.scheduleWarm();
        },
        { once: true }
      );

      // If metadata already arrived before we wired up (cached file).
      if (v.readyState >= 1) {
        this.restore();
        this.paintAll();
        this.scheduleWarm();
      }
    }

    /** Grab preview frames around the playhead when the browser is idle. */
    scheduleWarm() {
      clearTimeout(this.warmTimer);
      const run = () => this.warmThumbs();
      if (typeof requestIdleCallback === 'function') this.idleHandle = requestIdleCallback(run, { timeout: 2500 });
      else this.warmTimer = setTimeout(run, 1200);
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

      /* --- speed --- */
      ui.btnSpeed.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleSpeedMenu();
      });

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
      for (const evt of ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'focusin']) {
        ui.stage.addEventListener(evt, () => this.wake(), { passive: true });
      }
      ui.ui.addEventListener('pointerleave', () => this.scheduleIdleHide());

      /* --- close the speed menu on outside click --- */
      document.addEventListener('pointerdown', (e) => {
        if (this.ui.speedMenu.hidden === false && !e.target.closest('.vpe-speed-wrap')) {
          this.closeSpeedMenu();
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
      if (v.ended) return this.forget();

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
      this.settings = this.settingsChain.then(async () => {
        const got = await store.get('vpe:settings');
        const s = Object.assign({}, got['vpe:settings'] || {});
        s.speed = Math.round(v.playbackRate * 100) / 100;
        s.volume = Math.round(v.volume * 100) / 100;
        s.muted = !!v.muted;
        this.settings = s;
        await store.set({ 'vpe:settings': s });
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
      this.v.playbackRate = SPEEDS[next];
      this.paintSpeed();
    }

    setSpeed(value) {
      this.v.playbackRate = value;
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

    /* ---------------- speed menu ---------------- */

    buildSpeedMenu() {
      const menu = this.ui.speedMenu;
      menu.innerHTML = '';
      for (const s of SPEEDS) {
        const item = el('button', 'vpe-speed-item', s.toFixed(1) + 'x');
        item.setAttribute('role', 'menuitemradio');
        item.dataset.speed = String(s);
        item.title = s === 1 ? 'Normal speed' : `${s < 1 ? 'Slower' : 'Faster'} - ${s}x`;
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          this.setSpeed(s);
          this.closeSpeedMenu();
        });
        menu.appendChild(item);
        this.ui.speedItems.push(item);
      }
    }

    toggleSpeedMenu() {
      const open = this.ui.speedMenu.hidden;
      this.ui.speedMenu.hidden = !open;
      this.ui.btnSpeed.classList.toggle('vpe-on', open);
      if (open) {
        this.paintSpeed();
        this.scheduleIdleHide();
      }
    }

    closeSpeedMenu() {
      this.ui.speedMenu.hidden = true;
      this.ui.btnSpeed.classList.remove('vpe-on');
    }

    toggleKeys() {
      const open = this.ui.keys.hidden;
      this.ui.keys.hidden = !open;
      this.ui.btnKeys.classList.toggle('vpe-on', open);
      this.scheduleIdleHide();
    }

    /* ---------------- painting ---------------- */

    paintAll() {
      this.paintTime();
      this.paintBuffered();
      this.paintPlayState();
      this.paintVolume();
      this.paintSpeed();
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
      const halfWidth = box.offsetWidth / 2 || 84;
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
     * Frame grabs come from a hidden second <video> pointing at the same src,
     * so the visible one keeps playing untouched. Only positions the main
     * element has already buffered are grabbed, which means the browser serves
     * them from its own cache and nothing extra is downloaded.
     */
    thumbStep() {
      const d = this.duration();
      return d > 0 ? Math.max(2, Math.ceil(d / 40)) : 5; // ~40 grabs per video
    }

    thumbKey(t) {
      const step = this.thumbStep();
      return clamp(Math.round(t / step) * step, 0, Math.max(0, this.duration() - 0.1));
    }

    isBuffered(t) {
      const b = this.v.buffered;
      for (let i = 0; i < b.length; i++) {
        if (t >= b.start(i) && t <= b.end(i)) return true;
      }
      return false;
    }

    ensureThumbVideo() {
      if (this.thumbVideo || this.thumbBroken) return this.thumbVideo;
      const src = this.v.currentSrc || this.v.src;
      if (!src) return null;

      const t = document.createElement('video');
      t.muted = true;
      t.setAttribute('playsinline', '');
      t.setAttribute('preload', 'auto');
      t.setAttribute('aria-hidden', 'true');
      t.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;left:-9999px;top:0';
      t.src = src;
      this.ui.stage.appendChild(t);
      this.thumbVideo = t;
      return t;
    }

    requestThumb(t) {
      if (this.duration() <= 0) return;
      const key = this.thumbKey(t);
      const hit = this.thumbCache.get(key);
      if (hit) {
        this.paintThumb(hit);
        return;
      }
      // Never leave a frame from another position sitting under this
      // position's timestamp. If we have no data yet, show the time alone.
      if (!this.isBuffered(key)) {
        this.thumbPending = null;
        this.clearThumb();
        return;
      }
      if (this.thumbPending !== key && this.thumbInflight !== key) this.thumbPending = key;
      this.pumpThumbs();
    }

    paintThumb(entry) {
      const thumb = this.ui.previewThumb;
      thumb.style.height = entry.h + 'px';
      thumb.style.backgroundImage = 'url("' + entry.url + '")';
      thumb.classList.add('vpe-has-thumb');
    }

    clearThumb() {
      const thumb = this.ui.previewThumb;
      thumb.style.backgroundImage = '';
      thumb.style.height = ''; // back to the collapsed height, leaving just the time
      thumb.classList.remove('vpe-has-thumb');
    }

    pumpThumbs() {
      if (this.thumbInflight != null || this.thumbPending == null) return;
      const t = this.thumbPending;
      const tv = this.ensureThumbVideo();
      if (!tv) {
        this.thumbPending = null;
        return;
      }

      this.thumbPending = null;
      this.thumbInflight = t;

      const onSeeked = () => {
        tv.removeEventListener('seeked', onSeeked);
        try {
          if (tv.videoWidth && tv.videoHeight) this.grabThumb(tv, t);
        } catch {
          this.thumbBroken = true; // canvas tainted (e.g. file://): time only
        }
        this.thumbInflight = null;
        this.pumpThumbs();
      };

      // A pending seek can be superseded; settle for whichever we are on.
      tv.addEventListener('seeked', onSeeked);
      const guard = setTimeout(() => {
        if (this.thumbInflight === t) {
          tv.removeEventListener('seeked', onSeeked);
          this.thumbInflight = null;
          this.pumpThumbs();
        }
      }, 2500);

      tv.addEventListener('seeked', () => clearTimeout(guard), { once: true });
      try {
        tv.currentTime = t;
      } catch {
        clearTimeout(guard);
        tv.removeEventListener('seeked', onSeeked);
        this.thumbInflight = null;
        this.pumpThumbs();
      }
    }

    grabThumb(tv, t) {
      const W = 160;
      const H = clamp(Math.round((W * tv.videoHeight) / tv.videoWidth), 68, 200);

      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      canvas.getContext('2d').drawImage(tv, 0, 0, W, H);

      let url;
      try {
        url = canvas.toDataURL('image/jpeg', 0.6);
      } catch {
        this.thumbBroken = true;
        return;
      }

      const entry = { url, h: H };
      this.thumbCache.set(t, entry);
      if (this.thumbCache.size > 60) {
        this.thumbCache.delete(this.thumbCache.keys().next().value);
      }

      // The pointer may have moved on while this frame was being decoded.
      if (this.thumbKey(this.previewT) !== t) return;

      this.paintThumb(entry);
    }

    /** Warm the frames around the playhead so hovering there feels instant. */
    warmThumbs() {
      if (this.thumbBroken || this.duration() <= 0) return;
      const t = this.v.currentTime;
      for (const key of [this.thumbKey(t), this.thumbKey(t + this.thumbStep())]) {
        if (!this.thumbCache.has(key) && this.isBuffered(key)) {
          this.thumbPending = key;
          this.pumpThumbs();
        }
      }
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
      this.ui.btnSpeed.textContent = rate.toFixed(1) + 'x';
      this.ui.btnSpeed.classList.toggle('vpe-off', rate !== 1);
      for (const item of this.ui.speedItems) {
        const on = Math.round(Number(item.dataset.speed) * 100) === Math.round(rate * 100);
        item.classList.toggle('vpe-on', on);
        item.setAttribute('aria-checked', on ? 'true' : 'false');
      }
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

    wake() {
      this.ui.ui.classList.remove('vpe-idle');
      this.scheduleIdleHide();
    }

    scheduleIdleHide() {
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        if (this.v.paused || this.v.ended) return; // always show while paused
        if (this.ui.speedMenu.hidden === false) return;
        if (this.ui.keys.hidden === false) return;
        if (document.fullscreenElement) return; // never hide in fullscreen
        this.ui.ui.classList.add('vpe-idle');
      }, IDLE_HIDE_MS);
    }

    /* ---------------- keyboard ---------------- */

    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (t === this.ui.volume || t === this.ui.seek) return;

      const v = this.v;
      const k = e.key;

      const handled = () => {
        e.preventDefault();
        e.stopPropagation();
        this.wake();
      };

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
        case 'Escape':
          if (!this.ui.speedMenu.hidden) {
            this.closeSpeedMenu();
            return handled();
          }
          if (!this.ui.keys.hidden) {
            this.toggleKeys();
            return handled();
          }
          return; // leave Escape to the browser (exits fullscreen)
        default:
          if (/^[0-9]$/.test(k)) {
            this.jumpRatio(Number(k) / 10);
            this.savePosition();
            return handled();
          }
      }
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