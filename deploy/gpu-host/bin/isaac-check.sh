#!/bin/bash
# Opens a space the way a booking does, on a throwaway disk: VS Code, the screen, the GPU and a short training must work.
# Only when nobody has a booking now or within 30 minutes, with smaller limits so that a real space still fits beside it.
set -uo pipefail
here=$(dirname "$0"); N=isaac-self-check; R=/run/cbgpu-isaac-check; D=/var/tmp/cbgpu-isaac-check
"$here/quiet.sh" 30 || exit 75
clean() { docker rm -f $N >/dev/null 2>&1; rm -rf $R $D; }; clean; trap clean EXIT
bad() { echo "FAILED: $1" >&2; docker logs --tail 15 $N >&2 2>&1; tail -15 $D/check.log 2>/dev/null | cut -c1-200 >&2; exit 1; }
install -d -o 2100 -g 2100 -m 0700 $D; install -d -m 2770 -o 2100 -g cbgpu-space $R
docker run -d --name $N --gpus all --network cbgpu-isaac --hostname isaac --cap-drop ALL --security-opt no-new-privileges \
  --memory 14g --memory-swap 14g --cpus 6 --cpu-shares 256 --pids-limit 4096 --shm-size 2g --read-only --tmpfs /tmp:exec,size=4g,mode=1777 --tmpfs /var/tmp:size=1g,mode=1777 \
  -e ACCEPT_EULA=Y -e OMNI_KIT_ACCEPT_EULA=YES -e PRIVACY_CONSENT=N -v $D:/home/work -v $R:/run/space -v /var/lib/cbgpu-isaac/seed:/opt/cbgpu/seed:ro "${CBGPU_IMAGE:-cbgpu-isaac}" >/dev/null || bad 'the space did not start'
for _ in $(seq 120); do [ -S $R/code.sock ] && [ -S $R/screen.sock ] && break; sleep .5; done
for s in code screen; do
  for _ in $(seq 20); do code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' --unix-socket $R/$s.sock http://localhost/); [[ $code =~ ^(200|302)$ ]] && break; sleep 1; done
  [[ $code =~ ^(200|302)$ ]] || bad "$s answers $code"
done
docker exec $N nvidia-smi -L >/dev/null || bad 'no GPU inside'
timeout 240 docker exec $N train --task Isaac-Cartpole --num_envs 256 --max_iterations 20 > $D/check.log 2>&1 & job=$!
while kill -0 $job 2>/dev/null; do sleep 2; [ -z "$(docker ps -q --filter label=cbgpu.booking)" ] || { echo 'a booking began, stepping aside'; exit 75; }; done
wait $job || bad 'training'; grep -q 'Learning iteration 19/20' $D/check.log || bad 'training did not finish'
echo 'VS Code, screen, GPU and training work'
