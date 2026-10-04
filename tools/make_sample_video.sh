#!/usr/bin/env bash
# Generate a 90s silent test clip with a burnt-in timestamp, for exercising the
# player.  Deliberately carries no audio track: a tone playing for 90 seconds
# while you scrub around is tiresome, and nothing here needs sound.
#   ./tools/make_sample_video.sh
# Result: tmp/movie.mp4
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$here/tmp/movie.mp4"
mkdir -p "$here/tmp"

font="${VPE_TEST_FONT:-}"
if [[ -z "$font" ]]; then
  for c in \
    /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf \
    /usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf \
    /System/Library/Fonts/Supplemental/Arial.ttf; do
    [[ -f "$c" ]] && font="$c" && break
  done
fi
if [[ -z "$font" ]]; then
  echo "No usable font found. Set VPE_TEST_FONT=/path/to/a.ttf" >&2
  exit 1
fi

ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "testsrc2=size=854x480:rate=25:duration=90" \
  -vf "drawtext=fontfile=${font}:text='%{pts\\:hms}':fontsize=110:fontcolor=white:borderw=5:bordercolor=black:x=(w-text_w)/2:y=(h-text_h)/2" \
  -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -profile:v baseline \
  -an "$out"

echo "wrote $out ($(du -h "$out" | cut -f1))"