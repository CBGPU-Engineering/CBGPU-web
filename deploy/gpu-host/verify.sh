#!/bin/bash
# Read-only check of the whole setup, about 10 seconds:  sudo deploy/gpu-host/verify.sh     Exit 1 when something is wrong.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd); H=/home/cbgpu; bad=0
say() { if [ "$2" = 0 ]; then echo "ok    $1"; else echo "FAIL  $1"; bad=1; fi; }
q() { curl -sfG http://127.0.0.1:9090/api/v1/query --data-urlencode "query=$1" | jq -r '.data.result[]?.value[1]'; }
yes() { [ "$(q "$2")" = "${3:-1}" ]; say "$1" $?; }
echo '# service'; yes 'every target answers' 'min(cbgpu_probe_up)'; yes 'Isaac Sim spaces can open' 'min(cbgpu_isaac_ready)'
yes 'every program runs' 'min(cbgpu_unit_up)'; yes 'TPS is measured on both servers' 'sum(cbgpu_minecraft_tick_measured)' 2
yes 'readings are fresh' 'time() - cbgpu_collect_timestamp_seconds < bool 90'
curl -sf http://127.0.0.1:9090/consoles/cbgpu.html | grep -q CBGPU; say 'dashboard' $?
echo '# alerts'; promtool test rules "$here/etc/rules.test.yml" >/dev/null 2>&1; say 'alert rules pass their tests' $?
[ "$(curl -s http://127.0.0.1:9090/api/v1/alertmanagers | jq '.data.activeAlertmanagers|length')" = 1 ]; say 'alerts are routed' $?
journalctl -u cbgpu-alert-discord --no-pager -o cat | grep '^delivered' >/dev/null; say 'an alert has reached Discord' $?
echo '# world backups on this computer'; yes 'none is overdue' 'count(ALERTS{alertname="WorldBackupStale"}) or vector(0)' 0
yes 'scheduled jobs succeeded (4)' 'sum(cbgpu_job_ok)' 4; yes 'no serious hole has a fix waiting' 'sum(cbgpu_vulnerabilities_fixable)' 0
echo '# code'
while read -r a b; do cmp -s "$here/$a" "$b"; say "same as git: $b" $?; done < <(
  for f in "$here"/bin/*; do echo "bin/${f##*/} /opt/cbgpu/ops/${f##*/}"; done; for f in "$here"/units/*; do echo "units/${f##*/} /etc/systemd/system/${f##*/}"; done
  for f in prometheus rules alertmanager; do echo "etc/$f.yml /etc/cbgpu-ops/$f.yml"; done
  echo "etc/modprobe.conf /etc/modprobe.d/cbgpu-unused.conf"; echo "etc/sysctl.conf /etc/sysctl.d/90-cbgpu.conf"
  echo "etc/ignore-wrong-router.conf /etc/systemd/network/10-netplan-eno1.network.d/ignore-wrong-router.conf"
  echo "etc/sshd.conf /etc/ssh/sshd_config.d/00-cbgpu-keys-only.conf"
  for s in cbgpu-minecraft cbgpu-minecraft-web cbgpu-isaac-web; do echo "limits/$s.service.conf $H/.config/systemd/user/$s.service.d/cbgpu.conf"; done)
repo=$(cd "$here/../.." && pwd)  # the running games and spaces against this branch
for f in scripts/minecraft-host.mts scripts/minecraft-restore.mts scripts/serve.mts src/lib/mcRules.ts; do cmp -s "$repo/$f" "$H/CBGPU-web/$f"; say "same as git: running $f" $?; done
cmp -s "$repo/deploy/minecraft/cbgpu-minecraft.service" $H/.config/systemd/user/cbgpu-minecraft.service; say 'same as git: cbgpu-minecraft.service' $?
for f in session.sh firewall.sh; do cmp -s "$repo/gpu-pc/isaac/$f" /opt/cbgpu/isaac/$f; say "same as git: /opt/cbgpu/isaac/$f" $?; done
for f in web tunnel; do cmp -s "$repo/deploy/minecraft/cbgpu-minecraft-$f.service" $H/.config/systemd/user/cbgpu-minecraft-$f.service; say "same as git: cbgpu-minecraft-$f.service" $?; done
cmp -s "$repo/deploy/isaac/cbgpu-isaac-web.service" $H/.config/systemd/user/cbgpu-isaac-web.service; say 'same as git: cbgpu-isaac-web.service' $?
[ -z "$(sudo -u cbgpu git -C "$repo" status --porcelain -- deploy gpu-pc scripts src tests)" ]; say 'everything is committed' $?
echo '# exposure'; open=$(ss -tlnH | awk '{print $4}' | grep -vE '^(127\.|\[::1\]|\[::ffff:127\.|.*:22$)' | sort -u | tr '\n' ' '); [ -z "$open" ]; say "listening beyond this computer: ${open:-none}" $?
[ "$(sshd -T -C user=cbgpu,host=x,addr=10.0.0.1 | grep -c '^passwordauthentication no')" = 1 ]; say 'SSH takes keys only' $?
loose=$(find $H/.cbgpu-* $H/.cloudflared /etc/cbgpu-ops -maxdepth 2 -type f \( -name '*.env' -o -name '*.key' -o -name '*token' -o -name '*.pem' -o -name '*.toml' -o -path '*cloudflared*.json' \) -perm /077); [ -z "$loose" ]; say "secret files are private $loose" $?
for u in cbgpu-minecraft-web cbgpu-isaac-web; do grep -q '^NoNewPrivs:.*1' /proc/"$(systemctl --machine=cbgpu@.host --user show -p MainPID --value $u)"/status; say "$u cannot become root" $?; done
[ "$(grep -c '^NoNewPrivs:.*1' /proc/"$(pgrep -u cbgpu -f '^/home/cbgpu/.cbgpu-minecraft/java/.*jars/paper.jar')"/status)" = 1 ]; say 'the games cannot become root' $?
echo '# limits'; g=/sys/fs/cgroup/user.slice/user-1000.slice/user@1000.service/app.slice/cbgpu-minecraft.service
[ "$(cat $g/memory.max)" = 15032385536 ] && [ "$(cat $g/cpu.weight)" = 800 ] && [ "$(cat $g/memory.low)" = 10737418240 ]; say 'Minecraft: 14 GB at most, 10 GB protected, CPU first' $?
grep -q -- '--memory 36g --memory-swap 36g --cpus 18' /opt/cbgpu/isaac/session.sh; say 'Isaac Sim: 36 GB and 18 threads at most' $?
exit $bad
