#!/bin/bash
# Monitoring, alerts and resource limits of the GPU computer. Run again after any change here:  sudo deploy/gpu-host/install.sh
# Never restarts the games or Isaac Sim, opens no outside port. Replaced files are kept in /var/backups/cbgpu-ops.
set -euo pipefail
user=cbgpu; home=$(getent passwd $user | cut -d: -f6); uid=$(id -u $user); here=$(cd "$(dirname "$0")" && pwd)
keep=/var/backups/cbgpu-ops/$(date -u +%Y%m%dT%H%M%S); changed=
put() { # source, destination, mode, owner
  if [ -f "$2" ] && cmp -s "$1" "$2"; then return; fi
  if [ -f "$2" ]; then install -d -m 0700 "$keep$(dirname "$2")"; cp -a "$2" "$keep$2"; fi
  install -D -m "${3:-0644}" -o "${4:-root}" -g "${4:-root}" "$1" "$2"; changed+=" $2 "
}
args() { local t; t=$(mktemp); printf 'ARGS="%s"\n' "$2" > "$t"; put "$t" "/etc/default/$1"; rm "$t"; }

missing=(); for p in prometheus prometheus-alertmanager prometheus-node-exporter smartmontools restic jq; do dpkg -s $p >/dev/null 2>&1 || missing+=($p); done
if [ ${#missing[@]} -gt 0 ]; then
  for s in prometheus prometheus-alertmanager prometheus-node-exporter smartmontools; do systemctl mask $s.service 2>/dev/null; done  # their defaults listen everywhere
  NEEDRESTART_SUSPEND=1 DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${missing[@]}"
fi

install -d -m 0755 /etc/cbgpu-ops /etc/cbgpu-ops/consoles /opt/cbgpu/ops; install -d -m 0700 /var/lib/cbgpu-ops
for f in "$here"/bin/*; do put "$f" "/opt/cbgpu/ops/$(basename "$f")" 0755; done
for f in prometheus.yml rules.yml alertmanager.yml; do put "$here/etc/$f" /etc/cbgpu-ops/$f; done
put "$here/consoles/cbgpu.html" /etc/cbgpu-ops/consoles/cbgpu.html
put "$here/etc/logrotate" /etc/logrotate.d/cbgpu
put "$here/etc/sshd.conf" /etc/ssh/sshd_config.d/00-cbgpu-keys-only.conf
if [[ $changed == *00-cbgpu-keys-only* ]]; then sshd -t && systemctl reload ssh; fi  # open sessions stay
put "$here/etc/modprobe.conf" /etc/modprobe.d/cbgpu-unused.conf
put "$here/etc/sysctl.conf" /etc/sysctl.d/90-cbgpu.conf; sysctl -q -p /etc/sysctl.d/90-cbgpu.conf
put "$here/etc/ignore-wrong-router.conf" /etc/systemd/network/10-netplan-eno1.network.d/ignore-wrong-router.conf
if [[ $changed == *ignore-wrong-router* ]]; then networkctl reload; fi
args prometheus "--config.file=/etc/cbgpu-ops/prometheus.yml --storage.tsdb.path=/var/lib/prometheus/metrics2/ --storage.tsdb.retention.time=45d --storage.tsdb.retention.size=8GB --web.listen-address=127.0.0.1:9090 --web.console.templates=/etc/cbgpu-ops/consoles"
args prometheus-alertmanager "--config.file=/etc/cbgpu-ops/alertmanager.yml --storage.path=/var/lib/prometheus/alertmanager/ --web.listen-address=127.0.0.1:9093 --cluster.listen-address="
args prometheus-node-exporter "--web.listen-address=127.0.0.1:9100 --collector.textfile.directory=/var/lib/prometheus/node-exporter --collector.filesystem.mount-points-exclude=^/(dev|proc|run|sys|snap|var/lib/docker|mnt)($|/)"
for s in prometheus prometheus-alertmanager prometheus-node-exporter; do put "$here/limits/monitoring.conf" /etc/systemd/system/$s.service.d/cbgpu.conf; done
for f in "$here"/units/*; do put "$f" "/etc/systemd/system/$(basename "$f")"; done
for s in user user-$uid; do put "$here/limits/slice.conf" /etc/systemd/system/$s.slice.d/cbgpu.conf; done
put "$here/limits/user@1000.service.conf" /etc/systemd/system/user@$uid.service.d/cbgpu.conf
put "$here/limits/cbgpu-isaac-host.service.conf" /etc/systemd/system/cbgpu-isaac-host.service.d/cbgpu.conf
install -d -o $user -g $user "$home/.config/systemd/user"
for s in cbgpu-minecraft cbgpu-minecraft-web cbgpu-isaac-web; do install -d -o $user -g $user "$home/.config/systemd/user/$s.service.d"; put "$here/limits/$s.service.conf" "$home/.config/systemd/user/$s.service.d/cbgpu.conf" 0644 $user; done
install -d -o $user -g $user "$home/.config/systemd/user/app.slice.d"; put "$here/limits/slice.conf" "$home/.config/systemd/user/app.slice.d/cbgpu.conf" 0644 $user

promtool check config /etc/cbgpu-ops/prometheus.yml >/dev/null; amtool check-config /etc/cbgpu-ops/alertmanager.yml >/dev/null
systemctl unmask prometheus.service prometheus-alertmanager.service prometheus-node-exporter.service
systemctl daemon-reload; systemctl --machine=$user@.host --user daemon-reload  # limits take effect without a restart
own=(prometheus-node-exporter prometheus-alertmanager prometheus cbgpu-collect cbgpu-alert-discord)
timers=(); for f in "$here"/units/*.timer; do timers+=("$(basename "$f")"); done
systemctl enable "${own[@]}" "${timers[@]}"
# Only what changed: a restarted Alertmanager forgets which alerts still need their "resolved" message.
again() { local s=$1 f; shift; for f in "$@"; do if [[ $changed == *"$f"* ]]; then systemctl restart "$s"; return; fi; done; }
again prometheus-node-exporter default/prometheus-node-exporter prometheus-node-exporter.service.d
again prometheus-alertmanager default/prometheus-alertmanager prometheus-alertmanager.service.d alertmanager.yml
again prometheus "default/prometheus " system/prometheus.service.d prometheus.yml rules.yml
again cbgpu-collect collect.py cbgpu-collect.service
again cbgpu-alert-discord alert-discord.py cbgpu-alert-discord.service
systemctl start "${own[@]}" "${timers[@]}"
echo "changed:${changed:- nothing}"
