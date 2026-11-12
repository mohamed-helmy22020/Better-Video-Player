# AGENTS.md

Guidance for coding agents working in this repository.

## What this is

**Better Video Player** is a Manifest V3 browser extension for Brave/Chromium
(and any Chromium-based browser) that replaces the default UI for a video file
opened directly in a tab. It is plain JavaScript with no build step, no package
manager, no framework and no test runner. The extension is loaded unpacked from
the repository root.

The central design constraint: the page's own `<video>` element stays in the
document and keeps doing the decoding, streaming and seeking. The extension
adds an overlay and controls around it. Do not reimplement playback in a canvas,
WebGL or a custom MSE pipeline without a very good reason.

## Repository map

| Path | Purpose |
|---|---|
| `manifest.json` | MV3 manifest. Content script runs at `document_start`, top frame only. Only the `storage` permission plus host permissions. |
| `src/js/identity.js` | URL matching, file-name extraction, `name + size` resume key. Loaded before `player.js`, exposed as `globalThis.__VPE_ID__` (classic content scripts cannot use ES imports). |
| `src/js/ns.js` | Shared namespace `globalThis.__VPE__`; wires `ID` and `PAGE_URL`. |
| `src/js/constants.js` | Constants and `ICON` map. |
| `src/js/keymap.js` | Keyboard position mapping, wheel detents, stepped helper. |
| `src/js/helpers.js` | `debounce`, `waitForVideo`. |
| `src/js/store.js` | `chrome.storage` wrapper and `ask()` messenger. |
| `src/js/dom.js` | `el()` and `svg()` DOM helpers. |
| `src/js/format.js` | `fmt()`, `languageName()`. |
| `src/js/subtitle-parse.js` | Subtitle file decoding and format conversion. |
| `src/js/cue-render.js` | Subtitle cue DOM rendering and lookup templates. |
| `src/js/build-ui.js` | `buildUI()` DOM construction. |
| `src/js/player-core.js` | `Player` constructor. |
| `src/js/player-cue-link.js` | Whole-cue lookup links opened by double-click. |
| `src/js/player-*.js` | `Player` methods grouped by concern (lifecycle, audio, subtitles, painting, ...). |
| `src/js/boot.js` | Activation guards and bootstrap. |
| `src/css/*.css` | All player styles. Every selector is scoped under `html.vpe-page` so nothing leaks onto ordinary pages. |
| `src/js/background.js` | Service worker: settings defaults, byte-size probe for the resume key, message handlers. |
| `popup/` | Extension popup: settings and saved-position management. |
| `tools/devserver.py` | Dev-only static server with HTTP Range support. Required for seeking local samples. |
| `tools/harness/harness.html` | Dev-only page that loads the real player with browser APIs stubbed out. |
| `tools/make_*.sh`, `tools/make_icons.py` | Development generators. `tools/` is not referenced by the manifest. |
| `tmp/` | Gitignored. Generated sample media lives here. |

## Running and testing

```bash
# Range-capable server; browse to http://127.0.0.1:8731/
python3 tools/devserver.py 8731 .

# Generate the 90s silent test clip at tmp/movie.mp4
bash tools/make_sample_video.sh

# Rebuild icons after editing tools/make_icons.py
python3 tools/make_icons.py

# Cheap syntax check (there is no linter configured)
node --check src/js/boot.js src/js/player-*.js src/js/build-ui.js
node --check src/js/background.js
node --check popup/popup.js
```

Iterate on the player without loading the extension:

```text
http://127.0.0.1:8731/tools/harness/harness.html
http://127.0.0.1:8731/tools/harness/harness.html?src=/tmp/movie.mp4
http://127.0.0.1:8731/tools/harness/harness.html?src=/tmp/multiaudio.mp4&audio=spa
```

Harness query parameters:

- `src=` video URL, absolute or root-relative.
- `resume=` pre-seed a saved position in seconds.
- `speed=` starting playback rate.
- `audio=` preferred audio language tag (for example `spa`).

The harness stubs `chrome.storage`, `chrome.runtime.sendMessage`, and the
direct-video URL check. It uses localStorage under the `vpex.` prefix.

To test the real extension, reload the card at `brave://extensions`, then reload
the video tab. For `file://` playback, enable **Allow access to file URLs** on
the extension details page.

There is no automated test suite. Verify changes by exercising the harness and,
when relevant, the unpacked extension. Keep `node --check` clean.

## Audio tracks and the Chromium limitation

`HTMLMediaElement.audioTracks` is the only standard-ish way to enumerate and
switch audio tracks on a plain `<video src>`.

- Chromium/Brave expose it only when
  `brave://flags/#enable-experimental-web-platform-features` (or the Chromium
  equivalent) is enabled. Without the flag the property is `undefined`.
- Safari exposes it normally.
- Firefox gates it behind `media.track.enabled`.

The player therefore hides the audio button unless the browser reports more than
one track. Do not fake tracks or claim the browser has only one: hidden is the
honest state. To exercise the feature locally, enable the flag, generate a
multi-audio sample, and use the harness. For example:

```bash
ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i testsrc2=size=854x480:rate=25:duration=30 \
  -f lavfi -i sine=frequency=440:duration=30 \
  -f lavfi -i sine=frequency=880:duration=30 \
  -map 0:v -map 1:a -map 2:a -c:v libx264 -pix_fmt yuv420p -c:a aac \
  -metadata:s:a:0 language=eng -metadata:s:a:0 title=English \
  -metadata:s:a:1 language=spa -metadata:s:a:1 title=Spanish \
  tmp/multiaudio.mp4
```

The two tones let you hear the switch on a machine with audio. The picker
remembers a chosen language tag in `vpe:settings.audioLanguage`; it never
persists a per-file track id, because ids are not meaningful across files.

## Subtitles and the TextTrack limitation

Subtitles use the standard `HTMLMediaElement.textTracks` list, which does not
need a flag, but the browser's demuxer still decides which in-band tracks exist.
In particular Chromium does not enumerate MP4 `mov_text` subtitles in the
builds tested here, and WebM in-band WebVTT was not exposed either. Do not fake
embedded tracks: list what the browser reports, and let an external file cover
the rest.

- A `<track>` element exposes `trackEl.track` immediately after it is appended.
  Setting that track's `mode = 'hidden'` starts loading its cues while
  suppressing the browser's own caption layer.
- External files are read with `File.arrayBuffer()`, decoded as UTF-8, UTF-16
  with a BOM, or Windows-1252 as a fallback, converted to WebVTT, and attached
  as a `<track>` with a Blob URL. WebVTT, SRT, SUB, ASS and SSA are supported;
  `.sub` must use SRT-style timings (a MicroDVD frame-number file is rejected),
  and only the dialogue and timing survive from ASS/SSA, not its layout engine.
- The player paints cues itself in `.vpe-subs` rather than using the native
  caption box, so they can be styled and kept clear of the control bar.
- Cue markup is untrusted. `getCueAsHTML()` is rebuilt through the `CUE_TAGS`
  allow-list, never injected with `innerHTML`.
- `vpe:settings.subtitleLanguage` is only for embedded tracks, because a
  language tag is meaningful across files. An added file is session-only.
- `vpe:settings.wordLookupUrl` is the template for clickable subtitle words. It
  is read by the player and never written by it. A template without
  `${word}`, or one that does not resolve to an `http:`/`https:` URL, leaves
  words as plain text. Changing it must set `subCueKey = null` and re-render.
- `vpe:settings.cueLookupUrl` is the template for whole-cue links. It is read
  by the player and never written by it. Double-clicking a cue in the overlay
  or the cue list opens it only when the template contains `${cue}` and
  resolves to an `http:`/`https:` URL. Changing it must reset `subCueKey` and
  re-render an open cue list.
- `updateSubtitleText()` caches a key built from the active cues' id, timing and
  text. `subCueKey` must be reset whenever the active track changes, a track is
  removed, or an external file finishes loading. `timeupdate` and `seeked` also
  call it as a fallback for engines that are late with `cuechange`.

To exercise embedded subtitles, generate a file whose format the target browser
actually surfaces. External files can be tested with any small `.srt` or `.ass`
through **Add subtitle file…** in the harness.

## Conventions

- **No build step.** Files are loaded as-is. Do not add imports, bundlers or
  remote scripts. MV3 also forbids remote code.
- **Plain, modern JavaScript.** 2-space indent, single quotes, semicolons.
  Match the existing style. Prefer small helper functions near the code that
  uses them.
- **Explain *why*, not *what*.** Comments in this repository carry the design
  rationale: browser quirks, failure modes, and why an obvious alternative was
  rejected. Preserve and follow that style.
- **Scope all CSS** under `html.vpe-page`. Use the existing `el()` helper and
  `svg()` icon pattern rather than adding HTML templates.
- **Respect the painting model.** UI state is written by `paint*()` methods
  (`paintTime`, `paintVolume`, `paintSpeed`, `paintAudio`, `paintSubtitles`,
  ...), and `paintAll()` calls the set after metadata/layout changes. Add new
  controls the same way instead of mutating DOM in event handlers.
- **Panels** (speed, audio, subtitles, shortcuts) are hidden with the `hidden`
  attribute, toggle a `.vpe-on` class on their trigger, stop click propagation,
  and are included in `paintChrome()` / `scheduleIdleHide()`. Follow that
  pattern for any new popover.
- **The right-click menu mirrors the bar.** `paintContextMenu()` rebuilds its
  rows from current state and is called from the `paint*()` methods, so a row's
  label and icon cannot drift from the bar. Labels are written with
  `textContent` because track names are untrusted; icons come from `ICON`
  through `svg()`. A new control-bar action that should be reachable from the
  picture belongs in that list too.
- **Untrusted media metadata is untrusted.** Track labels, languages and file
  names come from the media file. Build DOM with `textContent`; never interpolate
  them into `innerHTML`.
- **Settings live in two places.** `DEFAULT_SETTINGS` in `src/js/background.js` is
  the source of truth; `DEFAULTS` in `popup/popup.js` only fills gaps for the
  popup UI. When adding a setting, update both and remember that
  `Player.persistSettings()` does a read-modify-write that must carry over
  values only the player writes.
- **Resume identity is `file name + byte size`.** Do not key positions on the
  URL, which can be signed or reshuffled. The size probe goes through the
  service worker; `file://` cannot be probed.
- **Commit style** follows Conventional Commits (`feat(player):`, `fix(...):`,
  `docs:`).

## Things that are easy to break

- **Keyboard shortcuts** are matched by produced character first, then by
  physical position (`e.code`) only for non-ASCII layouts. Do not turn the
  physical fallback into a general one: Shift+1 would become "jump to 10%".
- **The seek hover preview deliberately does not move the playhead** until a
  drag starts. Preserve that separation.
- **The preview canvas is painted, not exported as a data URL.** Cross-origin
  media taints it; `toDataURL()` would throw and lose previews for the session.
- **Auto-hide / reveal logic** is split between `vpe-idle` (timer) and
  `vpe-tucked` (pointer position). Panels and dragging must keep the chrome
  visible. Re-measure the zone after fullscreen changes.
- **The active subtitle track stays in `hidden` mode, never `showing`.**
  `showing` would turn the browser's own caption layer back on, on top of the
  player's overlay, and the two copies of the cue text would collide.
- **Subtitle cue text is untrusted markup.** Rebuild `getCueAsHTML()` through
  the `CUE_TAGS` allow-list; never pass cue text or track labels to
  `innerHTML`.
- **A double-clicked cue opens the cue lookup instead of fullscreen.** The
  stage `dblclick` handler checks `.vpe-sub-cue` after `.vpe-word`. Keep the
  overlay `pointer-events: none` except while a usable cue template is set, or
  the layer will intercept clicks meant for the picture.
- **The `subCueKey` cache must be invalidated** when the active track changes,
  a track is removed, or an external file finishes loading. Otherwise the
  overlay keeps the previous track's cues until the next cue boundary.
- **External subtitle Blob URLs belong to one track element.** Remove the
  element and `URL.revokeObjectURL()` in `removeSubtitle()`; the same file can
  be selected again without stacking rows.
- **A click that dismisses the right-click menu must not reach the stage.**
  `suppressStageClickUntil` swallows the click/dblclick pair that follows the
  dismissing pointer press. Without it, closing the menu also toggles playback
  (or enters fullscreen on a double click).
- **Keys inside the open right-click menu belong to the menu.** `onKey()` returns
  early when the event target is inside `.vpe-context`; the menu's own handler
  deals with arrows, `Home`/`End` and `Escape`, while `Space`/`Enter` reach the
  focused row as a normal button activation.
- **The right-click menu is rebuilt while it is open.** Play, pause, volume and
  track changes repaint it, so `paintContextMenu()` has to remember and restore
  the focused row index or keyboard focus drops to `<body>`.
- **Native context menu suppression is scoped to the player.** The panels keep
  their browser menu; only `contextmenu` events elsewhere on the stage are
  replaced.
- **`chrome.storage` can reject or disappear** when the extension context is
  torn down. The `store` wrapper resolves failures on purpose; do not replace
  fire-and-forget writes with unhandled promises.
- **The size probe must stream-cancel a non-206 response.** Draining a server
  response that ignored `Range` would download the entire video.

## Documentation

`README.md` is the user-facing source of truth for features, controls,
shortcuts, settings, supported formats and development. Any user-visible change
should update the relevant table or bullet there as part of the same change.
Keep this file aligned when architecture or workflows change.

## Code size and splitting (read this before editing)

This codebase is intentionally split into the smallest practical units. The
extension has no build step and no module system, so splitting is done with
ordered classic scripts that share state through `globalThis.__VPE__`.

Rules for every change:

- **Prefer a new small file over growing an existing one.** If a feature or a
  fix touches a file that is already long, extract the new behaviour into its
  own module instead of appending to it.
- **One concern per file.** Keep constants, helpers, parsers, rendering, DOM
  construction, and each `Player` method group in separate files. Do not
  re-introduce a "god file" such as the old `src/js/player-*.js`.
- **Keep files short.** Aim for roughly 50-250 lines. If a file passes ~300
  lines, split it by concern before adding more.
- **Register shared state on `globalThis.__VPE__`.** Never use ES `import`/
  `export` (MV3 content scripts cannot). Load order is declared in
  `manifest.json` and mirrored in `tools/harness/harness.html`; update both when
  adding a file.
- **Assign `Player` methods in grouped files** via `Object.assign(Player.prototype, { ... })`, keeping the constructor in `src/js/player-core.js`.
- **Run `node --check` on every touched file** and exercise the harness before
  finishing. There is no test runner.
