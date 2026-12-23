#!/bin/zsh
# Runs every check, four browsers at a time, with the node tests alongside and the smoothness check alone at the end.
# Usage: tests/browser/all.sh        everything
#        tests/browser/all.sh rest   everything but the smoothness check
#        tests/browser/all.sh smooth only the smoothness check (and the node tests)
cd "$(dirname "$0")/../.."; tmp=$(mktemp -d); typeset -a failed
run() { # one check: its output goes to its own file
  local name="$1"; local file=${name%% *}
  if [[ ! -f tests/browser/$file ]]; then echo "MISSING tests/browser/$file" > "$tmp/$name"; return 1; fi
  node tests/browser/${=name} > "$tmp/$name" 2>&1
}
batch() { local -a ids names; for c in "$@"; do run "$c" & ids+=($!); names+=("$c"); done
  for i in {1..$#ids}; do wait $ids[$i] || failed+=("$names[$i]"); echo "== $names[$i]"; cat "$tmp/$names[$i]"; done }
( node --test tests/*.test.mjs > "$tmp/node" 2>&1 || echo x > "$tmp/nodebad" ) & nodeid=$!
if [[ "$1" != smooth ]]; then
batch "journey.mjs" "pages.mjs" "frame.mjs" "control.mjs"
batch "whole-raffle.mjs" "whole-raffle.mjs hard" "client.mjs" "late.mjs"
batch "online.mjs names" "online.mjs told" "online.mjs raffle" "online.mjs desk"
batch "iphone.mjs" "encoder-phones.mjs" "older.mjs" # Safari's engine, ten Android sizes, and phones from before 2022
batch "event.mjs before" "event.mjs doors" "event.mjs raffle" "dark.mjs" # a whole event: 6 phones, 2 laptops
batch "same.mjs local" "same.mjs online" "android.mjs" "sound.mjs" # same: every page against the approved pictures
fi
[[ "$1" != rest ]] && batch "stage.mjs" # alone: it measures how smoothly the stage runs on this laptop
wait $nodeid; echo "== node tests"; grep -E '^ℹ (pass|fail)|^not ok|^✖' "$tmp/node"; [[ -f "$tmp/nodebad" ]] && failed+=("node tests")
rm -rf "$tmp"
if (( $#failed )); then echo "FAILED:"; printf '  %s\n' "$failed[@]"; exit 1; fi
echo "ALL PASS"
