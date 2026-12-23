#!/bin/bash
# Once, as root inside the Linux space (WSL): tools for students and no way back to Windows.
set -euo pipefail

# No C: drive, no Windows programs. Takes effect after `wsl --shutdown`.
cat > /etc/wsl.conf <<'EOF'
[boot]
systemd=true
[automount]
enabled=false
mountFsTab=false
[interop]
enabled=false
appendWindowsPath=false
EOF

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q python3 python3-venv python3-pip git build-essential curl ca-certificates e2fsprogs unattended-upgrades

# Locked accounts without a password; every open workspace runs as a different one.
for n in 0 1 2 3; do id "cw$n" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "cw$n"; done
install -d -m 0700 /var/lib/cbgpu /mnt/cbgpu
echo ready
