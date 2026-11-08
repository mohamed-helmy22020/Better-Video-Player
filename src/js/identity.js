/*
 * Shared helpers. Loaded before player.js in the page's isolated world and
 * exposed on globalThis so both scripts can talk without ES modules
 * (classic content scripts cannot use `import`).
 */
(() => {
  'use strict';

  const VIDEO_EXT =
    'mp4|m4v|webm|mkv|mov|avi|ogv|ogg|ogx|flv|wmv|mpeg|mpg|m2ts|mts|ts|3gp|3g2|f4v|mxf|divx|asf|vob|rm|rmvb';

  const EXT_RE = new RegExp(`\\.(${VIDEO_EXT})$`, 'i');

  /** Extension only -> "mp4" (lower case, no dot). */
  function extOf(url) {
    try {
      const m = new URL(url).pathname.match(EXT_RE);
      return m ? m[1].toLowerCase() : '';
    } catch {
      return '';
    }
  }

  /**
   * True when the URL points straight at a video file (a "bare" video URL),
   * ignoring query string and fragment. `?t=90` style time markers in the
   * query or hash are deliberately ignored so a bookmarked timestamp link
   * still counts as a direct video link.
   */
  function isDirectVideo(url) {
    return extOf(url) !== '';
  }

  /** Lower-cased file name from the URL path, e.g. "holiday.mp4". */
  function fileNameOf(url) {
    let name = '';
    try {
      const seg = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
      name = seg;
    } catch {
      name = '';
    }
    try {
      name = decodeURIComponent(name);
    } catch {
      /* malformed percent-encoding: keep the raw segment */
    }
    name = name.toLowerCase().trim();
    return name || 'video';
  }

  /**
   * URL with the fragment and common volatile query parameters removed.
   * Used only for display/diagnostics, not as the storage key.
   */
  function cleanUrl(url) {
    try {
      const u = new URL(url);
      u.hash = '';
      for (const k of [...u.searchParams.keys()]) {
        if (/^(t|start|time|timestamp|_t|begin|ss|ms|autoplay|token|sig|signature|expires|hdnea)$/i.test(k)) {
          u.searchParams.delete(k);
        }
      }
      return u.toString();
    } catch {
      return url;
    }
  }

  /**
   * Storage key for a resume position.
   *
   * Identity is "file name + byte size" on purpose: the same movie resumes
   * even if it moved to another folder, host or re-uploaded with a fresh
   * signed URL. `size` is null when we could not determine it (local files,
   * servers that hide Content-Length) and falls back to the file name only.
   */
  const POS_PREFIX = 'vpe:pos:';

  function makeKey(name, size) {
    const sizePart = Number.isFinite(size) && size > 0 ? String(size) : 'nosize';
    return POS_PREFIX + name + '|' + sizePart;
  }

  const isPosKey = (key) => key.startsWith(POS_PREFIX);

  globalThis.__VPE_ID__ = {
    VIDEO_EXT,
    EXT_RE,
    extOf,
    isDirectVideo,
    fileNameOf,
    cleanUrl,
    makeKey,
    isPosKey,
    POS_PREFIX,
  };
})();
