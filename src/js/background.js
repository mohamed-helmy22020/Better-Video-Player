/*
 * Service worker: settings defaults + byte-size probe.
 *
 * The size probe exists because resume positions are keyed on
 * "file name + size" instead of the URL, so a file that moved or was
 * re-uploaded with a fresh signed URL still resumes where it was left.
 */

const SETTINGS_KEY = 'vpe:settings';
const POS_PREFIX = 'vpe:pos:';

const DEFAULT_SETTINGS = {
  enabled: true,
  saveEverySec: 15,
  savePositions: true,
  speed: 1,
  volume: 1,
  muted: false,
  audioLanguage: '',
  subtitleLanguage: '',
  wordLookupUrl: '',
  cueLookupUrl: '',
  cueListFontSize: 12,
  subtitleDelay: 0,
  seekStep: 5,
  skipStep: 10,
  timeDisplay: 'elapsed-total',
  pinned: false,
  subtitleStyle: {
    fontSize: 20,
    fontFamily: 'system',
    color: '#ffffff',
    backgroundColor: '#000000',
    backgroundOpacity: 0.62,
    bottom: 48,
    bold: false,
    italic: false,
    outline: true,
    maxWidth: 92,
  },
};

/* ------------------------------------------------------------------ */
/* settings                                                            */
/* ------------------------------------------------------------------ */

async function readSettings() {
  const got = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(got[SETTINGS_KEY] || {}) };
}

chrome.runtime.onInstalled.addListener(async () => {
  const current = await readSettings();
  await chrome.storage.local.set({ [SETTINGS_KEY]: current });
});

/* ------------------------------------------------------------------ */
/* size probe                                                          */
/* ------------------------------------------------------------------ */

const probeCache = new Map(); // url -> { size, at }
const PROBE_TTL_MS = 30 * 60 * 1000;
const PROBE_TIMEOUT_MS = 8000;
// Bounded so a worker that stays alive a long time cannot accumulate one entry
// per distinct URL. Purely a cache: losing it just means re-probing.
const PROBE_CACHE_MAX = 200;

function isCacheable(url) {
  return /^https?:/i.test(url);
}

async function headSize(url) {
  const res = await fetch(url, {
    method: 'HEAD',
    cache: 'no-store',
    redirect: 'follow',
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });
  const len = res.headers.get('content-length');
  return len ? Number(len) : null;
}

/**
 * Servers that reject HEAD answer 405, so fall back to a one-byte ranged GET
 * and read the total out of Content-Range: bytes 0-0/<total>.
 */
async function rangedSize(url) {
  const res = await fetch(url, {
    method: 'GET',
    headers: { Range: 'bytes=0-0' },
    cache: 'no-store',
    redirect: 'follow',
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });
  // The body is only worth reading when the server honoured the range. A server
  // that strips Range answers 200 with the whole file, and draining that into a
  // buffer would pull down the entire video - a multi-gigabyte one would take
  // the browser with it. Cancel it instead; Content-Length below still has the
  // size we came for.
  if (res.status === 206) {
    try {
      await res.arrayBuffer(); // one byte, drained so the socket is not left open
    } catch {
      /* ignore */
    }
  } else {
    try {
      if (res.body) await res.body.cancel();
    } catch {
      /* ignore */
    }
  }
  const cr = res.headers.get('content-range');
  const m = cr && cr.match(/\/(\d+)\s*$/);
  if (m) return Number(m[1]);
  const len = res.headers.get('content-length');
  return len ? Number(len) : null;
}

async function probeSize(url) {
  if (!isCacheable(url)) return null; // file:// has no fetch access

  const hit = probeCache.get(url);
  if (hit && Date.now() - hit.at < PROBE_TTL_MS) return hit.size;

  let size = null;
  try {
    size = await headSize(url);
  } catch {
    /* HEAD blocked or offline - try the ranged GET below */
  }
  if (!size) {
    try {
      size = await rangedSize(url);
    } catch {
      size = null;
    }
  }

  probeCache.set(url, { size, at: Date.now() });
  while (probeCache.size > PROBE_CACHE_MAX) {
    probeCache.delete(probeCache.keys().next().value);
  }
  return size;
}

/* ------------------------------------------------------------------ */
/* messages                                                            */
/* ------------------------------------------------------------------ */

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  switch (msg.type) {
    case 'vpe:probe':
      reply(sendResponse, async () => ({ ok: true, size: await probeSize(msg.url) }));
      return true; // async
    case 'vpe:getSettings':
      reply(sendResponse, async () => ({ ok: true, settings: await readSettings() }));
      return true;
    case 'vpe:captureVisibleTab':
      reply(sendResponse, captureVisibleTab);
      return true;
    case 'vpe:clearPositions':
      reply(sendResponse, clearPositions);
      return true;
    default:
      return false;
  }
});

/**
 * Answer a message from an async handler. The listener has already returned by
 * the time the work finishes, so the channel is kept open by the `return true`
 * above; anything thrown in there still has to reach sendResponse, otherwise
 * the caller waits out the timeout for an answer that is never coming.
 */
function reply(sendResponse, work) {
  (async () => {
    try {
      sendResponse(await work());
    } catch (e) {
      sendResponse({ ok: false, error: String(e) });
    }
  })();
}

async function clearPositions() {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith(POS_PREFIX));
  if (keys.length) await chrome.storage.local.remove(keys);
  return { ok: true, cleared: keys.length };
}

async function captureVisibleTab() {
  return new Promise((resolve) => {
    try {
      chrome.tabs.captureVisibleTab(
        null,
        { format: "png" },
        (dataUrl) => {
          if (chrome.runtime.lastError || !dataUrl) {
            resolve({
              ok: false,
              error: chrome.runtime.lastError
                ? chrome.runtime.lastError.message
                : "capture failed",
            });
          } else {
            resolve({ ok: true, dataUrl });
          }
        },
      );
    } catch (e) {
      resolve({ ok: false, error: String(e) });
    }
  });
}
