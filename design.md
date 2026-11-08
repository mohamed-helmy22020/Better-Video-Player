# Design

This document describes the architecture of Better Video Player and the rules for
keeping it maintainable. Read it together with `AGENTS.md`.

## Goals

- Keep the page's native `<video>` element doing all decoding, streaming and
  seeking. The extension only adds an overlay and controls around it.
- Ship as plain JavaScript with no build step, no package manager, no framework.
- Keep every module small enough to read and edit in one screen.

## Runtime shape

The extension is a Manifest V3 content script that runs at `document_start` in
the top frame only. Classic content scripts cannot use ES modules, so modules
communicate through a shared namespace object:

```
globalThis.__VPE__   // created by src/js/ns.js
globalThis.__VPE_ID__ // created by src/js/identity.js
```

Each file is an IIFE that reads what it needs from `__VPE__` and registers its
own exports back onto it. Load order is declared in `manifest.json`
(`content_scripts[0].js`) and must be mirrored in
`tools/harness/harness.html`.

## Module map

| File | Responsibility |
|---|---|
| `src/js/identity.js` | URL matching, file name extraction, resume key. |
| `src/js/ns.js` | Creates `__VPE__`, attaches `ID` and `PAGE_URL`. |
| `src/js/constants.js` | Constants and the `ICON` SVG map. |
| `src/js/keymap.js` | Keyboard position mapping, wheel detents, `stepped()`. |
| `src/js/helpers.js` | `debounce()`, `waitForVideo()`. |
| `src/js/store.js` | `chrome.storage` wrapper and `ask()` messaging. |
| `src/js/dom.js` | `el()`, `svg()`. |
| `src/js/format.js` | `fmt()`, `languageName()`. |
| `src/js/subtitle-parse.js` | Subtitle decoding and format conversion. |
| `src/js/cue-render.js` | Cue DOM rendering and word lookup. |
| `src/js/build-ui.js` | `buildUI()` DOM construction. |
| `src/js/player-core.js` | `Player` constructor only. |
| `src/js/player-*.js` | `Player` methods grouped by concern. |
| `src/js/boot.js` | Activation guards and bootstrap. |

## Player class

`Player` is constructed in `src/js/player-core.js` and stored on `__VPE__.Player`.
Method groups live in `src/js/player-*.js` and attach to the prototype:

```js
Object.assign(Player.prototype, {
  methodName() { ... },
});
```

State is held on the instance (`this`). UI updates go through `paint*()`
methods, and `paintAll()` refreshes everything after metadata or layout
changes. Panels follow the established popover pattern.

## Painting model

- `paintTime`, `paintVolume`, `paintSpeed`, `paintAudio`, `paintSubtitles`,
  `paintContextMenu`, `paintChrome`, ...
- `paintAll()` calls the set after metadata/layout changes.
- New controls must be added the same way rather than mutating DOM in handlers.

## Adding a feature (keep it small)

1. Decide which concern it belongs to. If none fits, create a new
   `src/js/<concern>.js` file.
2. Put shared helpers on `__VPE__` so other modules can use them.
3. If it adds a `Player` method, add it to the relevant `player-*.js` file, or
   create a new `player-<concern>.js` file for a new concern.
4. Register the new file in `manifest.json` and `tools/harness/harness.html` in
   the correct load order.
5. Update `AGENTS.md` / this file if the module map changed.
6. Run `node --check` on every touched file and exercise the harness.

## Size budget

- Aim for 50-250 lines per file.
- If a file exceeds ~300 lines, split it before adding more code.
- Never recreate a single file that holds all player behaviour.
EOF
echo done