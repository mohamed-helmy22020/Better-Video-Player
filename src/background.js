/*
 * Service worker: settings defaults + byte-size probe.
 *
 * The size probe exists because resume positions are keyed on
 * "file name + size" instead of the URL, so a file that moved or was
 * re-uploaded with a fresh signed URL still resumes where it was left.
 */

const SETTINGS_KEY = 'vpe:settings';

const DEFAULT_SETTINGS = {
  enabled: true,
  saveEverySec: 15,
  savePositions: true,
  speed: 1,
  volume: 1,
  muted: false,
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
  // Drain so the connection is not left hanging; the body is 1 byte.
  try {
    await res.arrayBuffer();
  } catch {
    /* ignore */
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
  return size;
}

/* ------------------------------------------------------------------ */
/* messages                                                            */
/* ------------------------------------------------------------------ */

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  switch (msg.type) {
    case 'vpe:probe': {
      probeSize(msg.url).then((size) => sendResponse({ ok: true, size }));
      return true; // async
    }
    case 'vpe:getSettings': {
      readSettings().then((settings) => sendResponse({ ok: true, settings }));
      return true;
    }
    case 'vpe:clearPositions': {
      chrome.storage.local.get(null).then((all) => {
        const patch = {};
        let n = 0;
        for (const key of Object.keys(all)) {
          if (typeof key === 'string' && key.startsWith('vpe:pos:')) {
            patch[key] = null;
            n++;
          }
        }
        const done = Object.keys(patch).length
          ? chrome.storage.local.remove(Object.keys(patch))
          : Promise.resolve();
        return done.then(() => ({ ok: true, cleared: n }));
      }).then(sendResponse);
      return true;
    }
    default:
      return false;
  }
});