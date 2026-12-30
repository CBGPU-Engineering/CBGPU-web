#!/bin/bash
# Once on the GPU computer (Ubuntu, NVIDIA driver, Docker, nvidia-container-toolkit):  sudo gpu-pc/isaac/setup.sh <site user>
set -euo pipefail
user=${1:?the account the website runs as}; here=$(cd "$(dirname "$0")" && pwd)
id "$user" >/dev/null
getent group cbgpu-space >/dev/null || groupadd --system cbgpu-space
install -d -m 0755 /opt/cbgpu/isaac
install -m 0755 -o root -g root "$here/session.sh" "$here/firewall.sh" /opt/cbgpu/isaac/
# The site's account may run this one tool as root, nothing else through this file.
echo "$user ALL=(root) NOPASSWD: /opt/cbgpu/isaac/session.sh" > /etc/sudoers.d/80-cbgpu-isaac.new
chmod 0440 /etc/sudoers.d/80-cbgpu-isaac.new; visudo -cqf /etc/sudoers.d/80-cbgpu-isaac.new
mv /etc/sudoers.d/80-cbgpu-isaac.new /etc/sudoers.d/80-cbgpu-isaac
cat > /etc/systemd/system/cbgpu-isaac-firewall.service <<'U'
[Unit]
Description=Keeps the Isaac Sim spaces away from this computer and its network
Requires=docker.service
After=docker.service
PartOf=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/opt/cbgpu/isaac/firewall.sh
[Install]
WantedBy=docker.service
U
home=$(getent passwd "$user" | cut -d: -f6); repo=$(cd "$here/../.." && pwd)
cat > /etc/systemd/system/cbgpu-isaac-host.service <<U
[Unit]
Description=Lets the owner of the current booking into their Isaac Sim space
After=network-online.target docker.service cbgpu-isaac-firewall.service
Requires=cbgpu-isaac-firewall.service
[Service]
User=$user
SupplementaryGroups=cbgpu-space
EnvironmentFile=$home/.cbgpu-pc/web.env
ExecStart=$home/.local/bin/node $repo/gpu-pc/isaac/host.mjs
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload; systemctl enable cbgpu-isaac-host.service; systemctl enable cbgpu-isaac-firewall.service; systemctl restart cbgpu-isaac-firewall.service
systemctl restart cbgpu-isaac-host.service
echo ready
