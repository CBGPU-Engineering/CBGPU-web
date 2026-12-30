#!/bin/bash
# Weekly: which serious holes have a fix waiting? The list goes to /var/lib/cbgpu-ops/vulnerabilities.txt, the count to the monitoring.
# The scanner may see everything, so it is one exact, checked version; only its list of holes is fetched anew.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); "$here/quiet.sh" 20 || exit 75
T=aquasec/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36; V=cbgpu-scan; N=cbgpu-scan; W=/var/lib/cbgpu-ops; H=/home/cbgpu
OUT=/var/lib/prometheus/node-exporter/cbgpu-vulnerabilities.prom
clean() { docker rm -f $N-{db,host,minecraft,web,isaac} >/dev/null 2>&1 || true; docker volume rm -f $V >/dev/null 2>&1 || true; }; clean; trap clean EXIT
mkdir -p $W; docker volume create $V >/dev/null
t() { local n=$1; shift; docker run --rm --name $N-$n --cpus 4 --cpu-shares 128 --memory 8g --memory-swap 8g -e TMPDIR=/work -v $V:/work -v "$here/scan-accepted.txt:/accepted:ro" "$@"; }
t db $T --cache-dir /work/c image --download-db-only -q; t db $T --cache-dir /work/c image --download-java-db-only -q
go() { local n=$1 mode=$2; shift 2; local -a mount=(); while [ "$1" != -- ]; do mount+=("$1"); shift; done; shift
  t "$n" "${mount[@]}" $T --cache-dir /work/c "$mode" --cache-backend memory --skip-db-update --skip-java-db-update --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --ignorefile /accepted --timeout 40m -q -f json "$@" > "$W/scan-$n.json"; }
go host rootfs -v /:/h:ro -- --pkg-types os /h & a=$!
go minecraft rootfs -v $H/.cbgpu-minecraft:/t:ro -- --skip-dirs /t/backups --skip-dirs /t/old-26.3 /t & b=$!
go web fs -v $H/CBGPU-web/package-lock.json:/t/a/package-lock.json:ro -v $H/cbgpu-isaac/package-lock.json:/t/b/package-lock.json:ro -- /t & c=$!
bad=0; for p in $a $b $c; do wait $p || bad=1; done; [ $bad = 0 ]
go isaac image -v /var/run/docker.sock:/var/run/docker.sock -- cbgpu-isaac:latest
: > $W/vulnerabilities.txt.new; : > $OUT.new
for n in host minecraft web isaac; do
  # Kernel headers inside the image are only text; the kernel that runs is the host's.
  jq -r --arg n $n '.Results[]?.Vulnerabilities[]?|select($n!="isaac" or .PkgName!="linux-libc-dev")|[$n,.Severity,.VulnerabilityID,.PkgName,.InstalledVersion,.FixedVersion]|@tsv' $W/scan-$n.json | sort -u > $W/one; rm $W/scan-$n.json
  cat $W/one >> $W/vulnerabilities.txt.new; echo "cbgpu_vulnerabilities_fixable{where=\"$n\"} $(cut -f4 $W/one | sort -u | wc -l)" >> $OUT.new
done
rm $W/one; mv $W/vulnerabilities.txt.new $W/vulnerabilities.txt; chmod 0644 $OUT.new; mv $OUT.new $OUT; cat $W/vulnerabilities.txt $OUT
