(() => {
  "use strict";
  const VPE = (globalThis.__VPE__ = globalThis.__VPE__ || {});

  const SPEEDS = Array.from(
    { length: 20 },
    (_, i) => Math.round((i + 1) * 10) / 100,
  ); // 0.1 .. 2.0
  const MIN_RESUME_SEC = 3; // below this it is not worth restoring
  const TAIL_SEC = 10; // within this of the end the video counts as finished
  const SEEK_STEP = 5; // arrow keys
  const SKIP_STEP = 10; // J / L
  const FRAME_STEP = 1 / 25; // , / .

  const VOLUME_WHEEL_STEP = 0.05;
  const SPEED_WHEEL_STEP = 0.1;

  const THUMB_W = 192;
  const THUMB_H = 108;
  const IDLE_HIDE_MS = 5000;
  const ZONE_MARGIN = -8;
  const THUMB_SETTLE_MS = 130;
  const THUMB_FETCH_BUDGET = 24;
  const THUMB_CACHE_MAX = 48;

  const ICON = {
    play: '<path d="M8 5.14v13.72a1 1 0 0 0 1.53.85l10.72-6.86a1 1 0 0 0 0-1.7L9.53 4.29A1 1 0 0 0 8 5.14z"/>',
    pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/>',
    volMax:
      '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    volLow:
      '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    volMute:
      '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    pip: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="11" y="10" width="8" height="6" rx="1"/>',
    fsEnter:
      '<path d="M4 9V4h5v2H6v3H4zm11-5h5v5h-2V6h-3V4zM4 15h2v3h3v2H4v-5zm14 0h2v5h-5v-2h3v-3z"/>',
    fsExit:
      '<path d="M9 4v3H6v2H4V4h5zm6 0h5v5h-2V6h-3V4zM4 15h2v3h3v2H4v-5zm14 0h2v5h-5v-2h3v-3z"/>',
    saveOn:
      '<path d="M5 3h11l3 3v15H5V3zm2 2v5h8V5H7zm-1 8v6h10v-6H6zm7.5 1.2a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z"/>',
    saveOff:
      '<path d="M5 3h11l3 3v15H5V3zm2 2v5h8V5H7zm-1 8v6h10v-6H6zm7.5 1.2a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8z" fill-opacity=".35"/><path d="M4.2 2.4 2.4 4.2l3 3-3 3 1.8 1.8 3-3 3 3 1.8-1.8-3-3 3-3-1.8-1.8-3 3-3-3z"/>',
    audio: '<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/>',
    speed:
      '<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.6V12l3 2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    subtitle:
      '<rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10.2 9.8a2.3 2.3 0 1 0 0 4.4M17 9.8a2.3 2.3 0 1 0 0 4.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    list: '<path d="M4 6h2v2H4zM4 10.5h2v2H4zM4 15h2v2H4zM9 6h11v2H9zM9 10.5h11v2H9zM9 15h11v2H9z"/>',
    screenshot:
      '<path d="M9 3.5 7.5 6H4.5A1.5 1.5 0 0 0 3 7.5v9A1.5 1.5 0 0 0 4.5 18h15a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 19.5 6h-3L15 3.5H9z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    loop: '<path d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    pin: '<path d="M12 2 9.5 8H6l4 3-1.5 7L12 15.5 15.5 18 14 11l4-3h-3.5L12 2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    gear: '<path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  Object.assign(VPE, {
    SPEEDS,
    MIN_RESUME_SEC,
    TAIL_SEC,
    SEEK_STEP,
    SKIP_STEP,
    FRAME_STEP,
    VOLUME_WHEEL_STEP,
    SPEED_WHEEL_STEP,
    THUMB_W,
    THUMB_H,
    IDLE_HIDE_MS,
    ZONE_MARGIN,
    THUMB_SETTLE_MS,
    THUMB_FETCH_BUDGET,
    THUMB_CACHE_MAX,
    ICON,
    clamp,
  });
})();
