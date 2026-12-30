#!/bin/bash
# Every minute: a website that runs but has not answered three times in a row is restarted, at most three times in six hours.
# Not the Isaac Sim entrance or the games: restarting those would cut people off (the games have their own watch).
set -uo pipefail
S=${CBGPU_WATCH_STATE:-/run/cbgpu-web-watch}; OUT=${CBGPU_TEXTFILE:-/var/lib/prometheus/node-exporter}/cbgpu-web-watch.prom; mkdir -p "$S"
user() { systemctl --machine=cbgpu@.host --user "$@"; }
for one in ${CBGPU_WATCH:-cbgpu-minecraft-web=3000 cbgpu-isaac-web=3001}; do
  unit=${one%=*}; url=http://127.0.0.1:${one#*=}/; miss=$S/$unit.miss; done_=$S/$unit.restarts; touch "$done_"
  if curl -s -o /dev/null -m 10 "$url" || [ "$(user is-active "$unit.service")" != active ]; then rm -f "$miss"  # stopped on purpose or already restarting: systemd's business
  else
    n=$(($(cat "$miss" 2>/dev/null || echo 0) + 1)); echo $n > "$miss"; echo "$unit: no answer ($n)"
    if [ $n -ge 3 ]; then
      if [ "$(awk -v t=$(($(date +%s) - 21600)) '$1>t' "$done_" | wc -l)" -lt 3 ]; then date +%s >> "$done_"; echo "$unit: restarting"; user restart "$unit.service"; rm -f "$miss"
      else echo "$unit: restarted three times already, leaving it to a person"; fi
    fi
  fi
done
for f in "$S"/*.restarts; do u=$(basename "$f" .restarts); echo "cbgpu_web_auto_restarts{unit=\"$u\"} $(awk -v t=$(($(date +%s) - 21600)) '$1>t' "$f" | wc -l)"; done > "$OUT.new"; chmod 0644 "$OUT.new"; mv "$OUT.new" "$OUT"
