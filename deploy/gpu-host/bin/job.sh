#!/bin/bash
# job.sh <name> <command...>   runs a scheduled job and leaves its result for the monitoring. Exit 75 = skipped, nothing recorded.
set -uo pipefail
name=$1; shift; out=${CBGPU_TEXTFILE:-/var/lib/prometheus/node-exporter}/cbgpu-job-$name.prom
"$@"; code=$?
[ $code = 75 ] && { echo 'skipped'; exit 0; }
last=$(sed -n 's/^cbgpu_job_success_timestamp_seconds{.*} //p' "$out" 2>/dev/null); [ $code = 0 ] && last=$(date +%s)
{ echo "cbgpu_job_ok{job_name=\"$name\"} $((code == 0))"; [ -z "$last" ] || echo "cbgpu_job_success_timestamp_seconds{job_name=\"$name\"} $last"; } > "$out.new"
chmod 0644 "$out.new"; mv "$out.new" "$out"; exit $code
