<div align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="Better Video Player">
  <h1>Better Video Player</h1>
  <p><strong>A better player for the video files you open directly in the browser.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/manifest-MV3-4285f4" alt="Manifest V3">
    <img src="https://img.shields.io/badge/browser-Brave%20%2F%20Chromium-fb542b" alt="Brave and Chromium">
    <img src="https://img.shields.io/badge/permissions-storage%20%2B%20activeTab-34a853" alt="Storage and activeTab permissions">
  </p>
</div>

Open a `.mp4` straight from a URL and you normally get a bare video element with
three default controls and nothing else. This extension replaces that page with
an overlay on top of the very same video element, adding the things you actually
want: **0.1x - 2.0x speed on a slider**, **resume where you stopped**, buffered
ranges, hover frame previews, picture-in-picture, audio-track switching where
the browser exposes it, embedded or external subtitles, and keyboard shortcuts
on any keyboard layout.

It only activates when the tab's own URL points straight at a video file. Every
other page on the web is left completely untouched.

---

## Features

- **Speed from 0.1x to 2.0x on a slider.** Click the speed button to reveal a
  horizontal slider and drag it, or nudge by 0.1 with the `-` / `+` buttons either
  side of it, or scroll over the group. Audio pitch is preserved, so slow motion
  sounds like a slowed-down recording rather than a chipmunk.
- **Audio track switching, where the browser exposes it.** A file with more than
  one soundtrack gets a music-note button that lists the tracks by language;
  press `A` to cycle instead. The chosen language is remembered for the next
  video. On Chromium and Brave the track list only exists when
  `brave://flags/#enable-experimental-web-platform-features` is enabled, so the
  button stays hidden until then. Safari exposes it out of the box.
- **Subtitles, embedded or from a file.** A CC button lists every subtitle and
  caption track the browser exposes, plus **Add subtitle file…** for a WebVTT,
  SRT, SRT-style SUB, ASS or SSA file. A subtitle file can also be dragged and
  dropped onto the player to load it. The chosen embedded language is remembered
  for the next video; an added file applies to the current one and can be
  removed from the same list. The player paints the cues itself, so they sit
  clear of the control bar and keep a consistent style. Embedded tracks depend
  on the browser's demuxer; added files always work.
- **Clickable subtitle words (optional).** Set a **Word lookup URL** in the
  popup that contains `${word}` (for example
  `https://translate.google.com/?sl=auto&tl=ar&text=${word}&op=translate` or
  `www.example.com/${word}`); every word in a cue becomes a link that opens
  that URL with the word URL-encoded in a new tab. Links are unstyled until
  hovered, so subtitles keep their normal look. Bare hosts are prefixed with
  `https://`, only `http:`/`https:` targets open, and a template without
  `${word}` leaves the words as plain text. The template is applied live, so
  changing it re-renders the current cue.
- **Double-click a cue to open a link (optional).** Set a **Cue lookup URL** in
  the popup containing `${cue}` (for example
  `https://example.com/search?q=${cue}`); double-clicking a cue in the
  subtitle overlay or the cue list opens that URL with the whole cue text
  URL-encoded in a new tab. A missing template, one without `${cue}`, or a
  non-`http:`/`https:` target leaves double-click doing what it did before.
- **Resume where you stopped.** The position, speed and audio track are saved on a timer, on every seek,
  on pause and when you close the tab, and restored silently when you reopen the
  same file. A button in the bar switches saving off when you would rather not be
  tracked.
- **Resume follows the file, not the link.** Positions are keyed on file name
  plus byte size, so a clip resumes even after a signed URL expires or the file
  is re-uploaded somewhere else. A different file with the same name starts
  fresh.
- **Progress bar with buffered ranges** and hover previews: the timestamp under
  the cursor plus a real frame grab, which appears without the bar moving. The
  bar only follows your pointer once you press and drag.
- **Scroll to set volume and speed.** The wheel over the volume slider changes the
  volume, and over the speed group changes the speed, in the same 0.05 and 0.1
  steps as the arrow keys and the `+` / `-` buttons. A mouse wheel moves one step
  per notch; a trackpad glides through them.
- **Picture-in-picture** and **fullscreen**, plus click the picture to play or
  pause and double-click for fullscreen.
- **A right-click menu for the same controls.** Right-click the picture to get a
  vertical menu with play/pause, the 10 second skips, saving, audio,
  subtitles, the cue list, loop, mute, picture-in-picture, fullscreen and the
  shortcut list. The
  browser's own menu is replaced on the player, and the rows show the current
  state and shortcut.
- **The controls get out of the way.** The bar stays hidden until the mouse
  comes down towards the bottom of the screen, so moving across the picture
  leaves nothing in the way of what you are watching. Then 5 seconds without
  moving the mouse fades the bar and the cursor out, and the first nudge brings
  them straight back. Both halves work the same in fullscreen.

  The bar is held on screen whenever hiding it would get in the way: while you
  are dragging the seek bar, while a player panel or the right-click menu is
  open, and while the shortcut list is showing. The 5 second fade also waits
  while the video is paused. The big play button in the middle is never tucked
  away, since it is the way back into a paused video.
- **Keyboard shortcuts** for everything: frame stepping, digit jumps, volume,
  mute, speed, saving. They work on a non-English keyboard layout too.
- **Nothing is uploaded or downloaded.** No analytics, no remote code, and the
  only permission requested is `storage`.

> [!TIP]
> Positions live in the extension's own local storage and never leave the
> machine. Clear them any time from the popup.

---

## Install

The extension is loaded unpacked, straight from this folder.

1. Open `brave://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and select this folder
4. Open a video file directly, e.g. `https://example.com/clip.mp4`

To make it work for **local files** (`file:///home/you/Videos/movie.mp4`):

5. On the extension's card in `brave://extensions`, click **Details**
6. Turn on **Allow access to file URLs**

> [!NOTE]
> Opening a file from your disk counts as a direct video URL too, but browsers
> gate `file://` access behind that extra switch, which cannot be granted
> programmatically.

---

## Controls

| Control | How |
|---|---|
| Progress bar | Click or drag to seek. Hover previews the time and a frame **without moving the bar**; it tracks your pointer only once you press and drag. Buffered ranges are painted behind the played range. |
| Time display | Click the time to cycle elapsed/total, remaining and total |
| Play / pause | Button, click the picture, or `Space` / `K` |
| Back / forward | `10s` buttons, or `J` / `L` |
| Volume | Slider plus mute, remembered between videos. Scroll up or down over the slider to change it, or `↑` / `↓` |
| Audio track | Music-note button, shown when the file has more than one track. Pick a language from the list, or press `A` to cycle. The choice is remembered by language tag |
| Subtitles | CC button, or `C`. Pick a track, **Off**, or **Add subtitle file…**; an added file has a **×** to remove it. A subtitle file can also be dragged and dropped onto the player. The subtitle panel also has **Sync** controls to delay/advance cues by 0.1s. The **Aa** button gives live size/position tweaks for the current video only. The **List** button opens a scrollable cue list with search; matching text is highlighted, clicking a cue seeks there, and each cue has a **Copy** button for its text and a **Look up** button that opens the configured cue lookup URL (same as double-clicking). The live cue stays centred, and the header's **A−**/**A+** buttons change the cue text size. It is also in the right-click menu. Double-clicking a cue opens the configured cue lookup URL |
| A-B loop | `A-B` button in the bar. Set A (`I`) and B (`O`) points, set **Repeats** (0 = endless), toggle loop (`R`), clear (`X`). The loop turns off after the chosen number of A→B passes; while active, the bar button shows the remaining repeats. A and B marks are drawn on the progress bar with the span between them shaded, and seeking outside the range jumps to A |
| Loop video | Loop button in the bar, or the right-click menu. Repeats the whole file from the start |
| Picture in picture | Button, or `P` |
| Screenshot | Camera button, or right-click menu. Saves the current frame as a PNG |
| Fullscreen | Button, `F`, or double-click the picture |
| Right-click menu | Right-click the picture for the same controls in a vertical menu. `↑` / `↓`, `Home` / `End` move between rows; `Escape` closes |
| Speed | `-` / `1.0x` / `+` group. Click the middle button for a horizontal slider from `0.1x` to `2.0x` and drag it; the `-` and `+` buttons move it by `0.1` each. Scroll over the whole group — the buttons and the open slider — to change it, or `<` / `>` |
| Settings (gear) | Gear button opens a panel with speed, save toggle and pin toggle, to declutter the bar |
| Save position | Button, or `S`. Dims when off; switching it off stops new positions being written without deleting the ones already saved |
| Shortcut list | `?` button, or `?` |
| Reveal the bar | Move the mouse down towards the bottom of the screen. The bar appears a little before the pointer is on top of it, and goes away again as soon as you move back up into the picture |
| Auto-hide | The bar and the mouse cursor fade out 5 seconds after the pointer stops moving, in fullscreen too. Any mouse move, key press or click brings them back. The **Pin** button (or right-click menu) keeps the bar visible |

### Keyboard shortcuts

| Key | Action |
|---|---|
| `Space` / `K` | Play / pause |
| `J` / `L` | Back / forward 10 seconds |
| `←` / `→` | Back / forward 5 seconds |
| `↑` / `↓` | Volume up / down |
| `M` | Mute |
| `A` | Cycle audio track, when the file has more than one |
| `C` | Open / close the subtitle menu |
| `[` / `]` | Subtitle sync -0.1s / +0.1s |
| `S` | Turn position saving on / off |
| `F` | Fullscreen |
| `P` | Picture in picture |
| `<` / `>` | Slower / faster |
| `,` / `.` | Step one frame |
| `0` - `9` | Jump to 0% - 90% |
| `Home` / `End` | Start / end |
| `?` | Toggle the shortcut list |

Shortcuts follow the key you press, not the letter your layout prints. On a
Russian, Greek or Arabic keyboard, where no shortcut letter exists at all, the
player falls back to the physical key position, so `J` skips back 10 seconds
wherever it sits on your keyboard. A layout that does print the letter wins
first, so a French AZERTY user pressing the key labelled `J` gets skip-back
rather than whatever is in the `J` position on that layout.

Two limits worth knowing. Dvorak is the exception: it relabels the same physical
keys with different letters, and a web page has no way to ask which layout is
active, so read the shortcut list rather than the key cap. And `<`, `>` and `?`
are expected as ordinary characters, so a layout that only offers them behind
`AltGr` needs `Alt` + `,` / `.` / `/` instead, which the player leaves to the
browser.

### About the hover preview

Preview frames are grabbed from a hidden second `<video>` pointing at the same
file, so the visible one keeps playing undisturbed. That element is hard muted,
zero volume and forced back to paused if anything tries to change it, and it is
only created once you actually hover the bar.

A frame is snapped into a `<canvas>` and painted straight into the page rather
than exported as a data URL. That matters for videos served from another host
after a redirect: the canvas is tainted, `toDataURL` would throw, and a
data-URL design would lose previews for the rest of the session.

Two limits keep it from turning into a download:

- The grab waits about 130 ms for the pointer to settle, so sweeping across the
  bar does not fire a grab at every step.
- A position the browser has not buffered yet costs a real range request, and no
  more than 24 of those are made per page. Frames already buffered come out of
  the HTTP cache for free.

Where a frame is not available, the box collapses to just the timestamp rather
than showing a frame from the wrong moment. Frames are cached for the rest of the
session, so a second hover on the same spot is instant.

---

## Settings

Click the extension icon:

| Setting | Default | Notes |
|---|---|---|
| Use the custom player | on | Kill switch: turn off and video pages go back to the browser default |
| Default speed | `1.0x` | Applied on load, remembered between videos |
| Save position every | `15` seconds | Also configurable to 5, 10, 30 or 60 |
| Saved positions | &mdash; | Shows how many are stored, and **Clear all** removes them |
| Word lookup URL | empty | Template containing `${word}`; makes every subtitle word a link that opens the URL with the word URL-encoded in a new tab. Bare hosts get `https://`; only `http:`/`https:` targets open |
| Cue lookup URL | empty | Template containing `${cue}`; double-clicking a cue in the subtitle overlay or the cue list opens the URL with the cue text URL-encoded in a new tab. Same scheme rules as word lookup |
| Subtitle appearance | defaults | Font size, family, color, background color and opacity, vertical position, width, bold, italic and outline for the player's subtitle overlay |

Positions are saved when the timer fires, when you seek, when you pause, when
the tab is hidden, and on `pagehide`/`beforeunload`. When a video plays to the
end its saved position is deleted, so finishing something never leaves a
stray bookmark behind.

Whether saving is on at all is a **button in the control bar** (or `S`) rather
than a popup setting, because it is a per-session decision. It is remembered
across reloads, and switching it off stops new positions being written without
discarding the ones already stored, so an existing bookmark still resumes. The
one exception is finishing a video, which always deletes its record.

A resume is skipped when the stored position is under 3 seconds, or within the
last 10 seconds of the file, so you never get "resumed" back to the very end.

---

## How it works

The player is an **overlay on the page's own `<video>` element** rather than a
redirect to an extension page. The existing element is moved into a stage and
wrapped, so decoding, streaming and range seeking all stay native and nothing
needs reimplementing.

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest. 46 URL globs across 23 video extensions, narrowed again in JS |
| `src/js/identity.js` | URL matching, file name extraction and the `name + size` resume key |
| `src/js/boot.js` (+ `src/js/player-*.js`, `src/js/build-ui.js`, ...) | Builds the UI, wires the controls, handles resume and shortcuts |
| `src/css/*.css` | All styles, scoped under `html.vpe-page` so nothing leaks onto other pages |
| `src/js/background.js` | Settings defaults and the byte-size probe used by the resume key |
| `popup/` | Settings UI and saved-position management |

A few details worth knowing:

- **Matching happens twice.** `include_globs` keeps the content script off
  non-video pages for speed, and `EXT_RE` re-checks the pathname in JS because a
  glob like `*.mp4*` also matches a URL whose query string merely mentions an
  mp4.
- **The size probe asks the untouched URL.** It tries a `HEAD` first and falls
  back to a one-byte ranged `GET` reading `Content-Range` for servers that
  reject `HEAD`. Results are cached for 30 minutes behind an 8 second timeout,
  and the request goes to the original URL because signed links need their
  token intact.
- **Audio tracks come from the media element.** The picker reads
  `video.audioTracks` and switches by setting `enabled`, so it can only offer
  what the browser's own demuxer exposes. Chromium hides that API unless the
  experimental web-platform flag is on; when it is missing the button is hidden
  rather than pretending the file has a single track.
- **Subtitles are split between the browser and the player.** Embedded tracks
  are whatever `video.textTracks` exposes. An added file is decoded in the page,
  converted to WebVTT and attached as a `<track>` with a Blob URL. The active
  track is put in `hidden` mode, so the cues load without the browser's own
  caption layer, and the player draws sanitized cue markup in its own overlay.
  Only an embedded track's language is remembered (`vpe:settings.subtitleLanguage`);
  an added file belongs to the current page.
- **Subtitle words can be links.** When `vpe:settings.wordLookupUrl` contains
  `${word}`, cue text is split into words (Intl.Segmenter when available, a
  Unicode-aware regex otherwise) and each word is rendered as an `<a
  target="_blank" rel="noopener noreferrer">`. Markup tags survive; cue text
  never reaches `innerHTML` or a URL unsanitized, and only `http:`/`https:`
  targets are produced. The cue layer keeps `pointer-events: none` and only the
  words are clickable, so clicks on words do not toggle playback or enter
  fullscreen.
- **Whole cues can be links too.** When `vpe:settings.cueLookupUrl` contains
  `${cue}`, double-clicking a cue in the overlay or the cue list opens that
  template with the cue text URL-encoded, in a new tab. Missing templates,
  missing `${cue}`, and non-`http:`/`https:` targets leave the double-click
  with its previous behaviour. The overlay keeps `pointer-events: none` unless
  this template is usable, so it does not block the picture otherwise.

---

## Supported formats

23 extensions are matched: `mp4`, `m4v`, `webm`, `mkv`, `mov`, `avi`, `ogv`,
`flv`, `wmv`, `mpeg`, `mpg`, `m2ts`, `mts`, `ts`, `3gp`, `3g2`, `f4v`, `mxf`,
`divx`, `asf`, `vob`, `rm` and `rmvb`.

> [!IMPORTANT]
> Because the extension drives the browser's own `<video>` element, a format
> only plays if Brave can decode it. MP4, WebM and OGV are covered by any
> Chromium install; containers such as MKV, AVI, WMV, FLV or RMVB need whatever
> codec support your Brave build has.
>
> The same applies to multiple audio tracks: they can only be listed and
> switched when Brave exposes `video.audioTracks`, which currently requires
> `brave://flags/#enable-experimental-web-platform-features`.
>
> Embedded subtitles depend on the browser's demuxer too: Chromium only exposes
> the text tracks it can surface, and MP4 `mov_text` is commonly not among them.
> An external WebVTT, SRT, SRT-style SUB, ASS or SSA file does not depend on the
> container and works regardless.

---

## Development

```bash
# Range-capable static server for local video (seeking needs 206 responses)
python3 tools/devserver.py 8731 .

# Serve sample assets: generate one, then browse to it
bash tools/make_sample_video.sh

# Generate a 30s clip with English (440 Hz) and Spanish (880 Hz) audio tracks
bash tools/make_multiaudio_sample.sh

# Rebuild the icons after editing their source
python3 tools/make_icons.py
```

`tools/make_sample_video.sh` writes a 90 second clip with a burnt-in timestamp
to `tmp/movie.mp4`, so you can tell from the thumbnail whether a preview frame is
genuinely the right moment. It deliberately has **no audio track**, and the file
it generates is byte-identical each time, which is what the size-based resume key
tests rely on.

`tools/make_multiaudio_sample.sh` writes `tmp/multiaudio.mp4`, with an English
440 Hz tone and a Spanish 880 Hz tone, for exercising the audio-track picker.
Enable `brave://flags/#enable-experimental-web-platform-features` and restart
Brave first: without it, Chromium does not expose `video.audioTracks` at all, so
the button correctly stays hidden.

`tools/harness/harness.html` renders the player UI outside the extension so it can
be iterated on without reloading the unpacked extension. It accepts `?src=`,
`?resume=`, `?speed=` and `?audio=` query parameters; for example
`harness.html?src=/tmp/multiaudio.mp4&audio=spa` starts with the Spanish track
selected. The subtitle button works in the harness too, so an external
`.vtt`/`.srt`/`.ass` file can be tried with **Add subtitle file…** without
touching the extension.

After changing anything under `src/`, hit **Reload** on the extension card in
`brave://extensions` and reload the video tab.

> [!NOTE]
> `tools/` is development-only, and the `tmp/` folder it writes sample media
> into is gitignored. Nothing in either is referenced by `manifest.json`, so
> both can be left out of a store submission.
