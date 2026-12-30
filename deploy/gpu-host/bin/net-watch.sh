#!/bin/bash
# Every minute: no internet twice in a row while another router also answers on the cable = we probably took our address
# from the wrong one. Try the other; if that is no better, go back and wait ten minutes. Without another router nothing is touched.
set -uo pipefail
IF=${CBGPU_NET_IF:-eno1}; S=${CBGPU_NET_STATE:-/run/cbgpu-net-watch}; OUT=${CBGPU_TEXTFILE:-/var/lib/prometheus/node-exporter}/cbgpu-net-watch.prom
FIXED=${CBGPU_NET_FIXED:-/etc/systemd/network/10-netplan-eno1.network.d/ignore-wrong-router.conf}
TEMP=${CBGPU_NET_TEMP:-/run/systemd/network/10-netplan-eno1.network.d/net-watch.conf}  # gone after a restart
LEASE=${CBGPU_NET_LEASE:-/run/systemd/netif/leases/$(cat "/sys/class/net/$IF/ifindex")}
mkdir -p "$S"; touch "$S/switches"
online() { curl -s -o /dev/null -m 4 https://www.cloudflare.com/cdn-cgi/trace || curl -s -o /dev/null -m 4 https://www.google.com/generate_204; }
server() { sed -n 's/^SERVER_ADDRESS=//p' "$LEASE" 2>/dev/null; }
renew() { networkctl reload; sleep 1; networkctl reconfigure "$IF"; sleep 3; }
report() { echo "cbgpu_net_switches $(awk -v t=$(($(date +%s) - 21600)) '$1>t' "$S/switches" | wc -l)" > "$OUT.new"; chmod 0644 "$OUT.new"; mv "$OUT.new" "$OUT"; }
trap report EXIT

if [ "$(cat "/sys/class/net/$IF/carrier" 2>/dev/null)" != 1 ] || online; then rm -f "$S/miss"; exit 0; fi
n=$(($(cat "$S/miss" 2>/dev/null || echo 0) + 1)); echo $n > "$S/miss"; now=$(server); echo "no internet ($n), router: ${now:-none}"
[ $n -ge 2 ] || exit 0
if [ -z "$now" ]; then  # no address at all: our own temporary ban may be the reason
  if [ -f "$TEMP" ]; then echo 'no address, lifting the temporary ban'; rm -f "$TEMP"; renew; fi; exit 0
fi
if ping -I "$IF" -c 2 -W 2 -q 162.159.198.2 >/dev/null 2>&1; then echo 'the cable reaches the internet, so WARP or DNS is at fault, not the router'; exit 0; fi
[ $(($(date +%s) - $(cat "$S/failed" 2>/dev/null || echo 0))) -ge 600 ] || exit 0
banned=$(sed -n 's/^DenyList=//p' "$FIXED" 2>/dev/null)
other=$("$(dirname "$0")/dhcp-servers.py" "$IF" | grep -vxF -e "$now" $(printf -- '-e %s ' $banned))
[ -n "$other" ] || { echo 'no other router answers, nothing to try'; exit 0; }
echo "leaving $now, trying: $(echo $other)"; mkdir -p "$(dirname "$TEMP")"; had=$(cat "$TEMP" 2>/dev/null)
printf '[DHCPv4]\nDenyList=%s\n' "$(echo $banned $now)" > "$TEMP"; chmod 0644 "$TEMP"; renew
for _ in 1 2 3 4; do if online; then echo "internet is back through $(server)"; date +%s >> "$S/switches"; rm -f "$S/miss" "$S/failed"; exit 0; fi; sleep 3; done
echo "no better, going back to $now"; date +%s > "$S/failed"
if [ -n "$had" ]; then printf '%s\n' "$had" > "$TEMP"; else rm -f "$TEMP"; fi; renew
