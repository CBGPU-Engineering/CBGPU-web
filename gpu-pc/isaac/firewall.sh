#!/bin/bash
# The spaces reach the internet, but not this computer (Minecraft, the site) or the school network.
set -euo pipefail
PATH=/usr/sbin:/usr/bin:/sbin:/bin
BR=br-isaac
docker network inspect cbgpu-isaac >/dev/null 2>&1 || docker network create --driver bridge --subnet 172.30.77.0/24 \
  --opt com.docker.network.driver.mtu=1280 --opt com.docker.network.bridge.name=$BR --opt com.docker.network.bridge.enable_icc=false cbgpu-isaac >/dev/null
rule() { iptables -C "$@" 2>/dev/null || iptables -I "$@"; }
iptables -N CBGPU-ISAAC 2>/dev/null || iptables -F CBGPU-ISAAC
for net in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 224.0.0.0/3; do iptables -A CBGPU-ISAAC -d "$net" -j DROP; done
rule DOCKER-USER -i $BR -m conntrack --ctstate NEW -j CBGPU-ISAAC
rule INPUT -i $BR -j DROP
