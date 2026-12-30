#!/bin/bash
# Root's only door for the site's side (installed as /opt/cbgpu/isaac/session.sh):
#   session.sh start <booking id> <person id>   opens that person's space
#   session.sh stop  <booking id>               ends it; the files stay on the person's disk
#   session.sh list                             open spaces
#   session.sh seed  <booking id>               keeps that space's graphics caches for new people (setup only)
#   session.sh tidy  [person id...]             deletes disks unused for 30 days, except these people's
# A person sees their own 50GB disk and read-only programs, never this computer, its network or other people's files.
set -euo pipefail
PATH=/usr/sbin:/usr/bin:/sbin:/bin
IMAGE=cbgpu-isaac NETWORK=cbgpu-isaac PEOPLE=/var/lib/cbgpu-isaac/people DISKS=/mnt/cbgpu-isaac SEED=/var/lib/cbgpu-isaac/seed RUN=/run/cbgpu-isaac
SIZE=50G KEEP_DAYS=30
UUID='^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
bad() { echo "$1" >&2; exit 2; }
action=${1:-}; [ $# -gt 0 ] && shift
install -d -m 0700 "$PEOPLE" "$DISKS"; install -d -m 0755 "$SEED"; install -d -m 0711 "$RUN"
exec 9>"$RUN/lock"; flock 9

spaces() { docker ps -a --filter label=cbgpu.booking --format '{{.Label "cbgpu.booking"}} {{.Label "cbgpu.person"}} {{.State}}'; }
close() { # booking, person
  docker stop -t 10 "isaac-$1" >/dev/null 2>&1 || true
  docker rm -f "isaac-$1" >/dev/null 2>&1 || true
  # Never touch the disk while a space may still be writing to it.
  if docker container inspect "isaac-$1" >/dev/null 2>&1; then echo "could not close $1" >&2; exit 5; fi
  if [[ $2 =~ $UUID ]]; then
    if mountpoint -q "$DISKS/$2"; then umount "$DISKS/$2"; fi
    rmdir "$DISKS/$2" 2>/dev/null || true
    [ ! -e "$PEOPLE/$2.img" ] || touch "$PEOPLE/$2.img" # last used
  fi
  rm -rf "${RUN:?}/$1"
}

case $action in
list) spaces ;;
stop)
  [[ ${1:-} =~ $UUID ]] || bad 'bad booking'
  close "$1" "$(spaces | awk -v b="$1" '$1==b{print $2}')" ;;
tidy)
  for one in "$@"; do [[ $one =~ $UUID ]] || bad 'bad person'; done
  find "$PEOPLE" -maxdepth 1 -name '*.img' -mtime +$KEEP_DAYS -printf '%f\n' | while read -r file; do
    person=${file%.img}
    [[ $person =~ $UUID ]] || continue
    [[ " $* " != *" $person "* ]] || continue
    mountpoint -q "$DISKS/$person" && continue
    rm -f "$PEOPLE/$file"; echo "deleted $person"
  done ;;
start)
  booking=${1:-}; person=${2:-}
  [[ $booking =~ $UUID && $person =~ $UUID ]] || bad 'bad id'
  if [ "$(spaces | awk -v b="$booking" '$1==b{print $3}')" = running ] && [ -S "$RUN/$booking/code.sock" ] && [ -S "$RUN/$booking/screen.sock" ]; then exit 0; fi
  # One GPU, one person.
  spaces | while read -r old who _; do close "$old" "$who"; done
  # The disks are promised, not reserved: keep room for the rest of this computer (Minecraft, the site).
  [ "$(df --output=avail -BG "$PEOPLE" | tail -1 | tr -dc 0-9)" -ge 60 ] || { echo 'this computer is almost out of disk' >&2; exit 6; }
  image=$PEOPLE/$person.img; disk=$DISKS/$person
  if [ ! -f "$image" ]; then truncate -s $SIZE "$image.new"; mkfs.ext4 -q -m 0 "$image.new"; mv "$image.new" "$image"; fi
  if losetup -j "$image" | grep -q .; then echo 'the disk is still in use' >&2; exit 5; fi
  e2fsck -p "$image" >/dev/null || [ $? -lt 4 ] || { echo 'the disk needs repair' >&2; exit 5; }
  mkdir -p "$disk"; mount -o loop,nosuid,nodev "$image" "$disk"
  chown 2100:2100 "$disk"; chmod 0700 "$disk"
  # The space makes its sockets here; the site's side reaches them through the folder's group.
  install -d -m 2770 -o 2100 -g cbgpu-space "$RUN/$booking"
  docker run -d --name "isaac-$booking" --label "cbgpu.booking=$booking" --label "cbgpu.person=$person" \
    --gpus all --network "$NETWORK" --hostname isaac --cap-drop ALL --security-opt no-new-privileges \
    --memory 36g --memory-swap 36g --cpus 18 --pids-limit 4096 --shm-size 4g \
    --read-only --tmpfs /tmp:exec,size=4g,mode=1777 --tmpfs /var/tmp:size=1g,mode=1777 --log-opt max-size=5m --log-opt max-file=2 \
    -e ACCEPT_EULA=Y -e OMNI_KIT_ACCEPT_EULA=YES -e PRIVACY_CONSENT=N \
    -v "$disk:/home/work" -v "$RUN/$booking:/run/space" -v "$SEED:/opt/cbgpu/seed:ro" "$IMAGE" >/dev/null
  for _ in $(seq 120); do
    [ -S "$RUN/$booking/code.sock" ] && [ -S "$RUN/$booking/screen.sock" ] && exit 0
    [ "$(docker inspect -f '{{.State.Running}}' "isaac-$booking")" = true ] || break
    sleep 0.5
  done
  docker logs --tail 20 "isaac-$booking" >&2 || true
  close "$booking" "$person"; exit 4 ;;
seed)
  # From a trial space only: its graphics caches become everyone's starting point, so the first run is quick.
  [[ ${1:-} =~ $UUID ]] || bad 'bad booking'
  docker exec -w /home/work "isaac-$1" tar -cf - .isaac/cache .cache/ov .cache/warp .nv > "$SEED/cache.tar.new"
  chmod 0644 "$SEED/cache.tar.new"; mv "$SEED/cache.tar.new" "$SEED/cache.tar" ;;
*) bad 'start, stop, list, tidy or seed' ;;
esac
