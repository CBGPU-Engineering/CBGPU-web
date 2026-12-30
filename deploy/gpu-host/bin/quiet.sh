#!/bin/bash
# quiet.sh <minutes>   succeeds when nobody uses the GPU and no booking runs or starts within that time. Unsure means no.
set -euo pipefail
[ -z "$(docker ps -q --filter label=cbgpu.booking)" ]
jq -e --argjson soon "$1" 'all(.[]; .state or .end < now*1000 or .start > (now + $soon*60)*1000)' /home/cbgpu/.cbgpu-pc/bookings.json >/dev/null
