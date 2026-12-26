#!/bin/zsh
# Runs every check, six at a time with the longest first, then the smoothness check alone at the end.
# Usage: tests/browser/all.sh        everything
#        tests/browser/all.sh rest   everything but the smoothness check
#        tests/browser/all.sh smooth only the smoothness check (and the node tests)
#        AT_ONCE=3 tests/browser/all.sh   fewer at a time, for a slower computer
cd "$(dirname "$0")/../.."; tmp=$(mktemp -d); typeset -a jobs failed
# one check: its output goes to its own file, and a name in "failed" if it did not pass
export tmp; one='f="$1"; s=$SECONDS; if [[ "$f" == node ]]; then node --test tests/*.test.mjs; else node tests/browser/${=f}; fi > "$tmp/$f" 2>&1 || print -r -- "$f" >> "$tmp/failed"; print -r -- "$((SECONDS - s)) s" > "$tmp/$f.time"'
pool() { printf '%s\0' "$@" | xargs -0 -n 1 -P ${AT_ONCE:-6} zsh -c "$one" check; for c in "$@"; do echo "== $c ($(<"$tmp/$c.time"))"; if [[ "$c" == node ]]; then grep -E '^ℹ (pass|fail)|^✖' "$tmp/$c"; else cat "$tmp/$c"; fi; done }
if [[ "$1" != smooth ]]; then
  # event: a whole event with 6 phones and 2 laptops. iphone, encoder-phones, older: Safari's engine, ten Android sizes, phones from before 2022
  jobs=("event.mjs raffle" "prizes.mjs" "encoder-phones.mjs" "journey.mjs" "control.mjs" "pages.mjs" "online.mjs raffle" "online.mjs desk" "whole-raffle.mjs" "event.mjs doors" "online.mjs told" "online.mjs names" "whole-raffle.mjs hard"
    "event.mjs before" "client.mjs" "late.mjs" "frame.mjs" "android.mjs" "iphone.mjs" "older.mjs" "sound.mjs" "dark.mjs" "random.mjs")
  pool "$jobs[@]" node
  AT_ONCE=2 pool "same.mjs local" "same.mjs online" "together.mjs" "presenter.mjs" # not in a crowd: every page against the approved pictures, and phones and laptops that must move together, with the sound in one place
fi
[[ "$1" == smooth ]] && pool node
[[ "$1" != rest ]] && pool "stage.mjs" # alone: it measures how smoothly the stage runs on this laptop
[[ -f "$tmp/failed" ]] && failed=("${(@f)$(<"$tmp/failed")}"); rm -rf "$tmp"
if (( $#failed )); then echo "FAILED:"; printf '  %s\n' "$failed[@]"; exit 1; fi
echo "ALL PASS"
