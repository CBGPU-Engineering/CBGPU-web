#!/bin/bash
# One closed VS Code per booking, as root inside the Linux space: session.sh start|stop <booking id>, or list
# The person sees their own disk (10GB) and read-only programs. Nothing else exists in there:
# no other person's files, no Windows drive, no local network.
set -euo pipefail
action=${1:-}; id=${2:-}
if [ "$action" = list ]; then ls /var/lib/cbgpu 2>/dev/null | sed -n 's/\.img$//p'; exit 0; fi
[[ $id =~ ^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]] || { echo 'bad id' >&2; exit 2; }
image=/var/lib/cbgpu/$id.img; disk=/mnt/cbgpu/$id; run=/run/cbgpu/$id; unit=cbgpu-code-$id
exec 9>/run/cbgpu.lock; flock 9

close() {
  systemctl stop "$unit" 2>/dev/null || true
  systemctl reset-failed "$unit" 2>/dev/null || true
  if mountpoint -q "$disk"; then umount "$disk"; fi
  rm -rf "$run"
}

if [ "$action" = stop ]; then
  close
  rmdir "$disk" 2>/dev/null || true
  rm -f "$image"
  exit 0
fi
[ "$action" = start ] || { echo 'start, stop or list' >&2; exit 2; }
if systemctl is-active -q "$unit" && [ -S "$run/socket" ]; then exit 0; fi
close

user=
for n in 0 1 2 3; do pgrep -u "cw$n" >/dev/null || { user=cw$n; break; }; done
[ -n "$user" ] || { echo 'no free place' >&2; exit 3; }

if [ ! -f "$image" ]; then truncate -s 10G "$image.new"; mkfs.ext4 -q -m 0 "$image.new"; mv "$image.new" "$image"; fi
mkdir -p "$disk"; mount -o loop,nosuid,nodev "$image" "$disk"
mkdir -p "$disk/project"
# Dark from the start; the person can change it.
if [ ! -e "$disk/.code" ]; then mkdir -p "$disk/.code/User"; echo '{ "workbench.colorTheme": "Dark 2026" }' > "$disk/.code/User/settings.json"; fi
chown -R -h "$user:$user" "$disk"; chmod 0700 "$disk"
install -d -m 0711 /run/cbgpu; install -d -m 0700 -o "$user" -g "$user" "$run"

# Name lookups go to this one address even when it is inside a blocked range.
dns=$(awk '/^nameserver/{print $2; exit}' /etc/resolv.conf)
systemd-run --quiet --unit="$unit" --collect \
  -p User="$user" -p Group="$user" -p UMask=0077 -p WorkingDirectory=/home/work \
  -p TemporaryFileSystem=/:ro \
  -p BindReadOnlyPaths="/usr /opt/code-server -/bin -/sbin -/lib -/lib64 /etc/alternatives /etc/ssl /etc/ld.so.cache /etc/passwd /etc/group /etc/nsswitch.conf /etc/hosts /etc/localtime /etc/resolv.conf" \
  -p BindPaths="$disk:/home/work $run:/run/code" \
  -p PrivateTmp=yes -p PrivateDevices=yes -p PrivateIPC=yes -p ProtectProc=invisible -p ProcSubset=pid \
  -p ProtectKernelTunables=yes -p ProtectKernelModules=yes -p ProtectKernelLogs=yes -p ProtectControlGroups=yes -p ProtectClock=yes -p ProtectHostname=yes \
  -p NoNewPrivileges=yes -p CapabilityBoundingSet= -p AmbientCapabilities= -p RestrictSUIDSGID=yes -p RestrictNamespaces=yes -p RestrictRealtime=yes -p LockPersonality=yes \
  -p RestrictAddressFamilies="AF_UNIX AF_INET AF_INET6 AF_NETLINK" -p SystemCallArchitectures=native -p SystemCallFilter=@system-service -p SystemCallErrorNumber=EPERM \
  -p IPAddressDeny="0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 224.0.0.0/3 ::1/128 ::ffff:0:0/96 fc00::/7 fe80::/10 ff00::/8" \
  ${dns:+-p IPAddressAllow="$dns"} \
  -p MemoryMax=16G -p MemorySwapMax=0 -p TasksMax=1024 -p CPUQuota=800% \
  --setenv=HOME=/home/work --setenv=SHELL=/bin/bash --setenv=PATH=/usr/local/bin:/usr/bin:/bin --setenv=LANG=C.UTF-8 \
  /opt/code-server/bin/code-server --socket /run/code/socket --socket-mode 600 --auth none \
  --disable-telemetry --disable-update-check --user-data-dir /home/work/.code --extensions-dir /home/work/.extensions /home/work/project

for _ in $(seq 60); do [ -S "$run/socket" ] && break; systemctl is-active -q "$unit" || break; sleep 0.5; done
# From here the person cannot swap the socket for a link to something else.
chown root:root "$run"; chmod 0711 "$run"
if [ -L "$run/socket" ] || [ ! -S "$run/socket" ]; then journalctl -u "$unit" -n 20 --no-pager >&2; close; exit 4; fi
