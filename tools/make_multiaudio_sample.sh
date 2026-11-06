#!/usr/bin/env bash
# Generate a 30s clip with two audio tracks so the audio-track picker can be
# exercised:
#   track 1: English, 440 Hz tone
#   track 2: Spanish, 880 Hz tone
#
# Chromium and Brave only expose HTMLMediaElement.audioTracks when the
# experimental web-platform features flag is enabled:
#   brave://flags/#enable-experimental-web-platform-features
#
# Result: tmp/multiaudio.mp4
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$here/tmp/multiaudio.mp4"
mkdir -p "$here/tmp"

ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "testsrc2=size=640x360:rate=25:duration=30" \
  -f lavfi -i "sine=frequency=440:duration=30" \
  -f lavfi -i "sine=frequency=880:duration=30" \
  -map 0:v -map 1:a -map 2:a \
  -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -profile:v baseline \
  -c:a aac -b:a 96k \
  -metadata:s:a:0 language=eng -metadata:s:a:0 title=English \
  -metadata:s:a:1 language=spa -metadata:s:a:1 title=Spanish \
  "$out"

echo "wrote $out ($(du -h "$out" | cut -f1))"
