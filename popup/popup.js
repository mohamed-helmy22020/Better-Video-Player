/* Popup: read/write the shared settings object and manage resume records. */

const SETTINGS_KEY = 'vpe:settings';
const POS_PREFIX = 'vpe:pos:';

// Only used to fill in gaps. The full set lives in background.js, and anything
// stored wins - so this staying short cannot silently reset a setting. Keep the
// two in step though, or a setting missing here reads as undefined in the UI.
const DEFAULTS = { enabled: true, saveEverySec: 15, savePositions: true, speed: 1, volume: 1, muted: false, audioLanguage: '', subtitleLanguage: '', wordLookupUrl: '', cueLookupUrl: '', cueListFontSize: 12, subtitleDelay: 0, seekStep: 5, skipStep: 10, timeDisplay: 'elapsed-total', pinned: false, subtitleStyle: { fontSize: 20, fontFamily: 'system', color: '#ffffff', backgroundColor: '#000000', backgroundOpacity: 0.62, bottom: 48, bold: false, italic: false, outline: true, maxWidth: 92 } };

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

async function saveSubtitleStyle(patch) {
  const current =
    settings.subtitleStyle && typeof settings.subtitleStyle === 'object'
      ? settings.subtitleStyle
      : { ...DEFAULTS.subtitleStyle };
  await saveSettings({ subtitleStyle: { ...current, ...patch } });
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

const WORD_LOOKUP_HINT =
  'Include ${word} where the clicked word should go. Bare hosts are prefixed with https://. Only http:/https: targets open; leave blank to disable clickable words.';

function refreshWordLookupHint(value) {
  const hint = $('wordLookupHint');
  const v = String(value == null ? $('wordLookupUrl').value : value).trim();
  if (v && !v.includes('${word}')) {
    hint.textContent = 'Missing ${word} placeholder; words stay plain text.';
    hint.classList.add('vpe-url-warn');
  } else {
    hint.textContent = WORD_LOOKUP_HINT;
    hint.classList.remove('vpe-url-warn');
  }
}

const CUE_LOOKUP_HINT =
  'Include ${cue} where the double-clicked cue text should go. Bare hosts are prefixed with https://. Only http:/https: targets open; leave blank to disable cue links.';

function refreshCueLookupHint(value) {
  const hint = $('cueLookupHint');
  const v = String(value == null ? $('cueLookupUrl').value : value).trim();
  if (v && !v.includes('${cue}')) {
    hint.textContent = 'Missing ${cue} placeholder; double-click stays disabled.';
    hint.classList.add('vpe-url-warn');
  } else {
    hint.textContent = CUE_LOOKUP_HINT;
    hint.classList.remove('vpe-url-warn');
  }
}

function render() {
  $('enabled').checked = settings.enabled !== false;

  const speed = Number(settings.speed);
  $('speed').value = String(Number.isFinite(speed) && speed >= 0.1 && speed <= 2 ? speed : 1);

  const every = Number(settings.saveEverySec);
  $('interval').value = String([5, 10, 15, 30, 60].includes(every) ? every : 15);

  $('wordLookupUrl').value = String(settings.wordLookupUrl || '');
  refreshWordLookupHint(settings.wordLookupUrl || '');

  $('cueLookupUrl').value = String(settings.cueLookupUrl || '');
  refreshCueLookupHint(settings.cueLookupUrl || '');

  $('seekStep').value = String(settings.seekStep != null ? settings.seekStep : 5);
  $('skipStep').value = String(settings.skipStep != null ? settings.skipStep : 10);

  const st = settings.subtitleStyle || DEFAULTS.subtitleStyle;
  $('subFontSize').value = String(st.fontSize != null ? st.fontSize : 20);
  $('subFontFamily').value = String(st.fontFamily || 'system');
  $('subColor').value = String(st.color || '#ffffff');
  $('subBgColor').value = String(st.backgroundColor || '#000000');
  $('subBgOpacity').value = String(st.backgroundOpacity != null ? st.backgroundOpacity : 0.62);
  $('subBottom').value = String(st.bottom != null ? st.bottom : 48);
  $('subMaxWidth').value = String(st.maxWidth != null ? st.maxWidth : 92);
  $('subBold').checked = !!st.bold;
  $('subItalic').checked = !!st.italic;
  $('subOutline').checked = st.outline !== false;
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

  $('seekStep').addEventListener('change', async (e) => {
    const value = Math.min(300, Math.max(1, Number(e.target.value) || 5));
    e.target.value = String(value);
    await saveSettings({ seekStep: value });
  });

  $('skipStep').addEventListener('change', async (e) => {
    const value = Math.min(300, Math.max(1, Number(e.target.value) || 10));
    e.target.value = String(value);
    await saveSettings({ skipStep: value });
  });

  $('wordLookupUrl').addEventListener('input', (e) => {
    refreshWordLookupHint(e.target.value);
  });
  $('wordLookupUrl').addEventListener('change', async (e) => {
    const value = String(e.target.value || '').trim();
    await saveSettings({ wordLookupUrl: value });
    refreshWordLookupHint(value);
    if (value && !value.includes('${word}')) flash('Missing ${word} placeholder');
  });

  $('cueLookupUrl').addEventListener('input', (e) => {
    refreshCueLookupHint(e.target.value);
  });
  $('cueLookupUrl').addEventListener('change', async (e) => {
    const value = String(e.target.value || '').trim();
    await saveSettings({ cueLookupUrl: value });
    refreshCueLookupHint(value);
    if (value && !value.includes('${cue}')) flash('Missing ${cue} placeholder');
  });

  $('subFontSize').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ fontSize: Number(e.target.value) });
  });
  $('subFontFamily').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ fontFamily: e.target.value });
  });
  $('subColor').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ color: e.target.value });
  });
  $('subBgColor').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ backgroundColor: e.target.value });
  });
  $('subBgOpacity').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ backgroundOpacity: Number(e.target.value) });
  });
  $('subBottom').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ bottom: Number(e.target.value) });
  });
  $('subMaxWidth').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ maxWidth: Number(e.target.value) });
  });
  $('subBold').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ bold: e.target.checked });
  });
  $('subItalic').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ italic: e.target.checked });
  });
  $('subOutline').addEventListener('change', async (e) => {
    await saveSubtitleStyle({ outline: e.target.checked });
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

  $('export').addEventListener('click', async () => {
    try {
      const all = await chrome.storage.local.get(null);
      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        data: all || {},
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vpe-backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      flash('Backup exported');
    } catch {
      flash('Could not export backup');
    }
  });

  $('import').addEventListener('click', () => {
    $('importFile').click();
  });

  $('importFile').addEventListener('change', async () => {
    const file = $('importFile').files && $('importFile').files[0];
    $('importFile').value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const data =
        parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data === 'object'
          ? parsed.data
          : parsed;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('invalid');
      }
      await chrome.storage.local.set(data);
      await loadSettings();
      render();
      await renderCount();
      flash('Backup imported');
    } catch {
      flash('Could not import backup');
    }
  });

  // Keep the count fresh while the popup is open.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (Object.keys(changes).some((k) => k.startsWith(POS_PREFIX))) renderCount();
  });
});
