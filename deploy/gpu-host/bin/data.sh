#!/bin/bash
# data.sh save   daily copies of every person's Isaac Sim disk, kept 14 days, on this computer's own SSD:
#                they help against deleted or damaged files, not against a broken SSD.
# data.sh test   opens the newest world backups and up to three disk copies in a temporary folder, then removes it.
# Get one back:  RESTIC_REPOSITORY=/var/backups/cbgpu-isaac restic --insecure-no-password snapshots    (then restore <id> --target <folder> --sparse)
set -euo pipefail
umask 077; PATH=/usr/sbin:/usr/bin:/sbin:/bin
STATE=/var/lib/cbgpu-ops; WORLDS=/home/cbgpu/.cbgpu-minecraft/backups; PEOPLE=/var/lib/cbgpu-isaac/people; DISKS=/mnt/cbgpu-isaac
export RESTIC_REPOSITORY=${CBGPU_REPO:-/var/backups/cbgpu-isaac} RESTIC_CACHE_DIR=$STATE/cache
mkdir -p "$STATE"; exec 9>"$STATE/data.lock"; flock -w 1800 9
r() { restic -q --insecure-no-password --retry-lock 5m "$@"; }
in_use() { mountpoint -q "$DISKS/$1" || losetup -j "$PEOPLE/$1.img" | grep -q .; }
room() { [ "$(df --output=avail -BG / | tail -1 | tr -dc 0-9)" -ge 120 ] || { echo 'less than 120 GB free' >&2; exit 1; }; }  # spaces need 60

save() {
  local bad=0 image person id before
  room; [ -f "$RESTIC_REPOSITORY/config" ] || r init
  shopt -s nullglob
  for image in "$PEOPLE"/*.img; do
    person=$(basename "$image" .img)
    if ! in_use "$person"; then
      before=$(stat -c %Y "$image")
      id=$(r backup --json --tag disk "$image" | jq -r 'select(.message_type=="summary").snapshot_id') || { bad=1; continue; }
      if ! in_use "$person" && [ "$(stat -c %Y "$image")" = "$before" ]; then continue; fi
      r forget "$id"  # opened while it was being read, so that copy may be torn
    fi
    if mountpoint -q "$DISKS/$person"; then r backup --tag live "$DISKS/$person" || bad=1; else bad=1; fi
  done
  r forget --group-by host,paths --keep-within-daily 14d --prune || bad=1
  r check || bad=1
  return $bad
}

check() {
  local to mnt id file image copy snap path
  room; to=$(mktemp -d "$STATE/test.XXXXXX"); mnt=$to/mnt; mkdir "$mnt"
  trap 'mountpoint -q "'"$mnt"'" && umount "'"$mnt"'"; rm -rf "'"$to"'"' EXIT
  for id in java mod; do
    file=$(find "$WORLDS/$id" -name '*.tar.gz' | sort | tail -1); [ -n "$file" ]
    mkdir "$to/$id"; tar -xzf "$file" -C "$to/$id" --no-same-owner
    echo "$id $(basename "$file"): $("$(dirname "$0")/check-world.py" "$to/$id")"; rm -rf "${to:?}/$id"
  done
  [ -f "$RESTIC_REPOSITORY/config" ] || { echo 'no disk copies yet' >&2; exit 1; }
  r snapshots --json --tag disk --latest 1 --group-by paths | jq -r '.[].snapshots[]|"\(.id) \(.paths[0])"' | shuf -n 3 > "$to/list"
  while read -r snap path; do
    r restore "$snap" --target "$to/disk" --sparse; copy=$to/disk$path
    e2fsck -fn "$copy" >/dev/null 2>&1 || { echo 'damaged disk copy' >&2; exit 1; }
    mount -o loop,ro,noload,nosuid,nodev,noexec "$copy" "$mnt"; find "$mnt" -xdev -type f -exec cat {} + > /dev/null
    echo "disk copy: $(find "$mnt" -xdev -type f | wc -l) files readable"; umount "$mnt"; rm -rf "$to/disk"
  done < "$to/list"
}
case ${1:-} in save) save ;; test) check ;; *) echo 'save or test' >&2; exit 2 ;; esac
