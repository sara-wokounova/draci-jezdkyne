#!/usr/bin/env bash
# The night search's sound effects (D50, D54), made from Sára's picks among the Runway variants in
# art/minigames/herb-search/sfx/variants/ (<sound>_<a|b|c>.mp3, committed as downloaded): mono, leading silence trimmed (S),
# cut to the sound's target length with a 50 ms fade-out, trailing silence trimmed (T), a gain to an RMS target of
# −14 dBFS (measured on the same chain up to T: gain = −14 − mean_volume; `--measure` prints it for every variant),
# peaks limited to −1 dBFS (L), 96 kbps, no metadata (E), into public/assets/minigames/herb-search/sfx/<sound>.mp3.
# Its own script, not a section of build-sfx.sh (D45): that one's check rebuilds it on a copy without these inputs.
# Sára's picks are in PICK (2026-12-23); DEFAULTS.sounds in herbRules.js names the four files. A new pick: set PICK, run.
#   bash scripts/build-herb-sfx.sh            (refuses while a pick is "?")
#   bash scripts/build-herb-sfx.sh --measure  (the gains of every variant, for GAIN below)
set -euo pipefail
cd "$(dirname "$0")/.."
A=art/minigames/herb-search/sfx/variants; P=public/assets/minigames/herb-search/sfx
SOUNDS=(sniff found daze dawn)
# Sára's pick per sound: a, b or c ("?" until she has picked: the script refuses to build).
declare -A PICK=([sniff]='a' [found]='a' [daze]='a' [dawn]='a')
# Each sound's target length in s (the plan's; daze and dawn at 2 s reach ~23–25 KB at 96 kbps: D54's 25 KB cap).
declare -A LEN=([sniff]=1.0 [found]=2.0 [daze]=2.0 [dawn]=2.0)
# The gain in dB per variant (`--measure`, ffmpeg 8.1).
declare -A GAIN=(
  [sniff_a]=3.2 [sniff_b]=6.2 [sniff_c]=1.7
  [found_a]=4.1 [found_b]=1.5 [found_c]=-2.4
  [daze_a]=11.6 [daze_b]=4.5 [daze_c]=0.7
  [dawn_a]=9.6 [dawn_b]=-0.8 [dawn_c]=0.0
)
# T, L and E are build-sfx.sh's (keep them the same); S trims the leading silence too.
S='silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:start_silence=0.02'
T='areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:start_silence=0.02,afade=t=in:d=0.02,areverse'
L='alimiter=limit=0.891:attack=1:release=30:level=disabled'
E='-vn -map_metadata -1 -c:a libmp3lame -b:a 96k -fflags +bitexact'
chain() { # the chain up to T for a sound
  echo "pan=mono|c0=0.5*c0+0.5*c1,$S,atrim=0:${LEN[$1]},afade=t=out:st=$(awk "BEGIN{print ${LEN[$1]} - 0.05}"):d=0.05,$T"
}
if [[ "${1:-}" == "--measure" ]]; then
  for s in "${SOUNDS[@]}"; do
    for v in a b c; do
      mean=$(ffmpeg -hide_banner -nostats -i "$A/${s}_$v.mp3" -af "$(chain "$s"),volumedetect" -f null - 2>&1 | sed -n 's/.*mean_volume: \(-*[0-9.]*\) dB/\1/p')
      echo "[${s}_$v]=$(awk "BEGIN{printf \"%.1f\", -14 - ($mean)}")"
    done
  done
  exit 0
fi
for s in "${SOUNDS[@]}"; do
  [[ "${PICK[$s]}" =~ ^[abc]$ ]] || { echo "no pick for $s yet: set PICK in $0" >&2; exit 1; }
done
# Never into art/ (the originals), also through a link at the output folder (as the other asset scripts, D23, D42);
# checked before anything is made. (Untested in the repo; build-zubr-sfx.sh's guard, tried by hand on 2026-11-18 with a junction.)
case "$(realpath -m "$P")/" in "$(realpath art)/"*) echo "refusing: $P leads into art/" >&2; exit 1 ;; esac
mkdir -p "$P"
for s in "${SOUNDS[@]}"; do
  v="${s}_${PICK[$s]}"
  rm -f "$P/$s.mp3" # a link there is removed, never written through (into art/)
  ffmpeg -y -i "$A/$v.mp3" -af "$(chain "$s"),volume=${GAIN[$v]}dB,$L" $E "$P/$s.mp3"
done
