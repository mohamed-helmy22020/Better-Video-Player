/* Popup: read/write the shared settings object and manage resume records. */

const SETTINGS_KEY = 'vpe:settings';
const POS_PREFIX = 'vpe:pos:';

const DEFAULTS = { enabled: true, saveEverySec: 15, speed: 1, volume: 1, muted: false };

const $ = (id) => document.getElementById(id);

let settings = { ...DEFAULTS };

function loadSettings() {
  return chrome.storage.local.get(SETTINGS_KEY).then((got) => {
    settings = { ...DEFAULTS, ...(got[SETTINGS_KEY] || {}) };
    return settings;
  });
}

function saveSettings(patch) {
  settings = { ...settings, ...patch };
  return chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

function countPositions() {
  return chrome.storage.local.get(null).then((all) => Object.keys(all).filter((k) => k.startsWith(POS_PREFIX)).length);
}

function flash(text) {
  const el = $('status');
  el.textContent = text;
  el.hidden = false;
  setTimeout(() => {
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

function renderCount() {
  countPositions().then((n) => {
    $('count').textContent = n === 0 ? 'No saved positions yet' : `${n} video${n === 1 ? '' : 's'} remembered`;
    $('clear').disabled = n === 0;
  });
}

document.addEventListener('DOMContentLoaded', () => {
  buildSpeedOptions($('speed'));

  loadSettings()
    .then(render)
    .then(renderCount);

  $('enabled').addEventListener('change', (e) => {
    saveSettings({ enabled: e.target.checked }).then(() => flash(e.target.checked ? 'Custom player on' : 'Custom player off'));
  });

  $('speed').addEventListener('change', (e) => {
    saveSettings({ speed: Math.round(Number(e.target.value) * 100) / 100 });
  });

  $('interval').addEventListener('change', (e) => {
    saveSettings({ saveEverySec: Number(e.target.value) });
  });

  $('clear').addEventListener('click', () => {
    chrome.storage.local.get(null).then((all) => {
      const keys = Object.keys(all).filter((k) => k.startsWith(POS_PREFIX));
      if (!keys.length) return renderCount();
      return chrome.storage.local.remove(keys).then(() => {
        renderCount();
        flash(`Cleared ${keys.length} saved position${keys.length === 1 ? '' : 's'}`);
      });
    });
  });

  // Keep the count fresh while the popup is open.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (Object.keys(changes).some((k) => k.startsWith(POS_PREFIX))) renderCount();
  });
});