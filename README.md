# Better Video Player

A Brave (Chromium) extension that replaces the browser's bare video page with a
proper player: a **0.1x - 2.0x speed control**, a real seek bar with buffered
ranges and hover time, keyboard shortcuts, and **resume exactly where you
stopped**.

It activates only when the tab's own URL points straight at a video file, so
every other site is left completely alone.

---

## Install

1. Open `brave://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and select this folder
4. Open a video file directly, e.g. `https://example.com/clip.mp4`

To make it work for **local files** (`file:///home/you/Videos/movie.mp4`):

5. On the extension's card in `brave://extensions`, click **Details**
6. Turn on **Allow access to file URLs**

---

## What it does

### Speed control - 0.1x to 2.0x in 0.1 steps

Click the speed button in the control bar for the 20-step menu
(`0.1x 0.2x ... 1.9x 2.0x`), or nudge it with `<` and `>`. Audio pitch is
preserved, so `0.3x` sounds like a slowed-down recording rather than a
chipmunk. Your chosen speed carries over to the next video.

### Resume where you stopped

The current playback position is saved:

- every **15 seconds** while playing (configurable: 5 / 10 / 15 / 30 / 60)
- whenever you **seek** (click the bar, drag, press an arrow or `J`/`L`)
- on **pause**, when the **tab is hidden**, and when the **page closes**
- and it is **cleared** once you reach the end of the video

Reopen the same file and it jumps straight back to that point. There is no
prompt - it just resumes, with a small fading "Resumed at 12:34" note.

Videos are matched by **file name + file size**, not by URL. So the position
survives the file being moved to another folder or host, or the link getting a
fresh signed `?token=` on a re-uploaded copy. A different video that happens to
share the name is kept separate because its size differs.

> Local files (`file://`) have no byte size available to the extension, so they
> are matched by file name only.

### Controls

| | |
|---|---|
| Progress bar | click or drag to seek, buffered ranges shown, hover for the time under the cursor |
| Play / pause | button, click the picture, or `Space` |
| Back / forward | `10s` buttons, or `J` / `L` |
| Volume | slider plus mute, remembered between videos |
| Picture in picture | button, or `P` |
| Fullscreen | button, `F`, or double-click the picture |
| Speed | button with the 20-step menu, or `<` / `>` |
| Shortcut list | `?` button, or `?` |

The bar fades out after 2.6 seconds of no mouse movement while playing, and
comes back on any movement or keypress. It never hides while paused or in
fullscreen.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `Space` / `K` | Play / pause |
| `J` / `L` | Back / forward 10 seconds |
| `&larr;` / `&rarr;` | Back / forward 5 seconds |
| `&uarr;` / `&darr;` | Volume up / down |
| `M` | Mute |
| `F` | Fullscreen |
| `P` | Picture in picture |
| `<` / `>` | Slower / faster |
| `,` / `.` | Step one frame |
| `0`-`9` | Jump to 0% - 90% |
| `Home` / `End` | Start / end |
| `?` | Show the shortcut list |
| `Esc` | Close the speed menu / shortcut list |

---

## Settings

Click the toolbar icon:

- turn the custom player on or off entirely
- pick the default speed
- change how often the position is saved
- see how many videos are remembered and clear them all

---

## Supported formats

Activation is based on the file extension in the URL:

`mp4` `m4v` `webm` `mkv` `mov` `avi` `ogv` `flv` `wmv` `mpeg` `mpg` `m2ts`
`mts` `ts` `3gp` `3g2` `f4v` `mxf` `divx` `asf` `vob` `rm` `rmvb`

The player reuses the browser's own `<video>` element, so it can only decode
what Brave can decode. `mp4` (H.264/AAC), `webm` (VP8/VP9/AV1, Opus/Vorbis)
and `ogv` always work. `mkv`, `avi`, `wmv`, `flv` and `rmvb` depend on the
codecs Brave ships - if the file plays with Brave's own controls before the
extension is enabled, it will still play with these controls.

Streaming URLs (`.m3u8` HLS, `.mpd` DASH) and video embedded in normal web
pages are deliberately **not** touched.

---

## How it is built

```
manifest.json          Manifest V3: narrow content-script globs, storage, SW
src/identity.js        URL -> extension / file name / storage key helpers
src/background.js      Service worker: settings defaults + byte-size probe
src/player.js          Detection, resume logic, player UI and shortcuts
src/player.css         Injected styles (scoped under html.vpe-page)
popup/                 Toolbar popup: settings + clear saved positions
tools/                 Development helpers, not part of the extension
tmp/                   Generated sample video, not part of the extension
```

The content script wraps the page's existing `<video>` element instead of
replacing it, so decoding, streaming and HTTP Range seeking stay entirely
native. Nothing is re-fetched or proxied.

Positions live in `chrome.storage.local` under `vpe:pos:<file name>|<size>`,
alongside a `vpe:settings` object. Nothing is ever sent anywhere.

---

## Development

None of this is needed to use the extension - it exists so the UI can be
iterated on without reloading the unpacked extension each time.

```bash
./tools/make_sample_video.sh          # writes tmp/movie.mp4 (90s, timecode burned in)
python3 tools/devserver.py 8731 .    # static server with HTTP Range support
```

Then open:

```
http://127.0.0.1:8731/tools/harness/harness.html?resume=32&speed=0.5
```

The harness stubs the extension APIs, loads the real `src/player.css`,
`src/identity.js` and `src/player.js`, and reproduces the DOM that Brave builds
for a bare video URL. Useful query parameters:

| Parameter | Effect |
|---|---|
| `?resume=32` | pre-seed a saved position of 32s, to test resuming |
| `?speed=0.5` | start at half speed |
| `?src=<url>` | test against a different video (defaults to `tmp/movie.mp4`) |

`tools/make_icons.py` regenerates `icons/*.png`.

### Packing for the Chrome Web Store

`tmp/` and `tools/` are not referenced by `manifest.json` and can be deleted or
excluded before zipping.