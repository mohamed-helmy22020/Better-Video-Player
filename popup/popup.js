/* Popup: read/write the shared settings object and manage resume records. */

const SETTINGS_KEY = 'vpe:settings';
const POS_PREFIX = 'vpe:pos:';

// Only used to fill in gaps. The full set lives in background.js, and anything
// stored wins - so this staying short cannot silently reset a setting. Keep the
// two in step though, or a setting missing here reads as undefined in the UI.
const DEFAULTS = { enabled: true, saveEverySec: 15, savePositions: true, speed: 1, volume: 1, muted: false, audioLanguage: '', subtitleLanguage: '' };

const $ = (id) => document.getElementById(id);

let settings = { ...DEFAULTS };

async function loadSettings() {
  try {
    const got = await chrome.storage.local.get(SETTINGS_KEY);
    settings = { ...DEFAULTS, ...(got[SETTINGS_KEY] || {}) };
  } catch {
    settings = { ...DEFAULTS };
  }
  return settings;
}

async function saveSettings(patch) {
  settings = { ...settings, ...patch };
  try {
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  } catch {
    flash('Could not save that setting');
  }
}

async function positionKeys() {
  try {
    const all = await chrome.storage.local.get(null);
    return Object.keys(all).filter((k) => k.startsWith(POS_PREFIX));
  } catch {
    return [];
  }
}

let flashTimer = 0;
function flash(text) {
  const el = $('status');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    el.hidden = true;
  }, 2400);
}

function buildSpeedOptions(select) {
  select.textContent = '';
  for (let i = 1; i <= 20; i++) {
    const value = i / 10;
    const opt = document.createElement('option');
    opt.value = String(value);
    opt.textContent = value.toFixed(1) + 'x' + (value === 1 ? ' (normal)' : '');
    select.appendChild(opt);
  }
}

function render() {
  $('enabled').checked = settings.enabled !== false;

  const speed = Number(settings.speed);
  $('speed').value = String(Number.isFinite(speed) && speed >= 0.1 && speed <= 2 ? speed : 1);

  const every = Number(settings.saveEverySec);
  $('interval').value = String([5, 10, 15, 30, 60].includes(every) ? every : 15);
}

async function renderCount() {
  const keys = await positionKeys();
  const n = keys.length;
  $('count').textContent = n === 0 ? 'No saved positions yet' : `${n} video${n === 1 ? '' : 's'} remembered`;
  $('clear').disabled = n === 0;
}

document.addEventListener('DOMContentLoaded', async () => {
  buildSpeedOptions($('speed'));

  await loadSettings();
  render();
  await renderCount();

  $('enabled').addEventListener('change', async (e) => {
    await saveSettings({ enabled: e.target.checked });
    flash(e.target.checked ? 'Custom player on' : 'Custom player off');
  });

  $('speed').addEventListener('change', async (e) => {
    await saveSettings({ speed: Math.round(Number(e.target.value) * 100) / 100 });
  });

  $('interval').addEventListener('change', async (e) => {
    await saveSettings({ saveEverySec: Number(e.target.value) });
  });

  $('clear').addEventListener('click', async () => {
    const keys = await positionKeys();
    if (!keys.length) {
      await renderCount();
      return;
    }
    try {
      await chrome.storage.local.remove(keys);
    } catch {
      flash('Could not clear the saved positions');
      return;
    }
    await renderCount();
    flash(`Cleared ${keys.length} saved position${keys.length === 1 ? '' : 's'}`);
  });

  // Keep the count fresh while the popup is open.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (Object.keys(changes).some((k) => k.startsWith(POS_PREFIX))) renderCount();
  });
});
