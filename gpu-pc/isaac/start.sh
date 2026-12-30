#!/bin/bash
# Inside the space, as the ordinary user: VS Code and the virtual monitor, each on a socket file
# in /run/space. There is no password here; only the computer outside can reach those files.
set -euo pipefail
export HOME=/home/work SHELL=/bin/bash
umask 007
mkdir -p "$HOME/project" "$HOME/.code/User" "$HOME"/.isaac/{cache,data,logs,hub}
if [ ! -e "$HOME/.isaac/seeded" ] && [ -f /opt/cbgpu/seed/cache.tar ]; then
  tar -xf /opt/cbgpu/seed/cache.tar -C "$HOME" --no-same-owner || true
  touch "$HOME/.isaac/seeded"
fi
[ -e "$HOME/.extensions" ] || cp -r /opt/cbgpu/extensions "$HOME/.extensions"
[ -e "$HOME/.code/User/settings.json" ] || cp /opt/cbgpu/settings.json "$HOME/.code/User/settings.json"
[ -e "$HOME/.isaac/guide" ] || { cp /opt/cbgpu/guide.md "$HOME/project/시작하기.md"; touch "$HOME/.isaac/guide"; }
rm -f /run/space/code.sock /run/space/screen.sock

export DISPLAY=:20
selkies session --unix-socket=/run/space/screen.sock --enable-basic-auth=false --enable-sharing=false \
  --file-transfers=none > /tmp/screen.log 2>&1 &
screen=$!
# The monitor's own key: with it, windows started from the VS Code terminal appear in the Isaac Sim tab.
for _ in $(seq 100); do
  key=$(compgen -G '/tmp/selkies-session-*/Xauthority' | head -1 || true)
  [ -n "$key" ] && XAUTHORITY=$key xwininfo -root >/dev/null 2>&1 && break
  sleep 0.2
done
export XAUTHORITY=$key
isaac-sim > /tmp/isaac.log 2>&1 &
# A closed tab keeps its terminals for 24 days, the longest a timer can hold.
code-server --socket /run/space/code.sock --socket-mode 660 --auth none --reconnection-grace-time 2140000 --disable-telemetry --disable-update-check --disable-getting-started-override \
  --user-data-dir "$HOME/.code" --extensions-dir "$HOME/.extensions" "$HOME/project" > /tmp/code.log 2>&1 &
wait -n "$screen" $!   # either one ending ends the space; opening it again starts a new one
