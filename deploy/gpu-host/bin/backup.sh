#!/bin/bash
# Encrypted copies of both services' data on another computer (restic). Settings: /etc/cbgpu-ops/backup.env (root only).
#   backup.sh         worlds, Isaac Sim disks, settings and code
#   backup.sh test    restores the newest copies into a temporary folder and checks them, then removes that folder
set -euo pipefail
umask 077
PATH=/usr/sbin:/usr/bin:/sbin:/bin
CONF=${CBGPU_BACKUP_ENV:-/etc/cbgpu-ops/backup.env}; STATE=${CBGPU_STATE:-/var/lib/cbgpu-ops}
H=${CBGPU_HOME:-/home/cbgpu}; MC=$H/.cbgpu-minecraft; PEOPLE=/var/lib/cbgpu-isaac/people; DISKS=/mnt/cbgpu-isaac
set -a; . "$CONF"; set +a   # RESTIC_REPOSITORY, RESTIC_PASSWORD_FILE
export RESTIC_CACHE_DIR=$STATE/cache
mkdir -p "$STATE/staging"; exec 9>"$STATE/lock"; flock -w 3600 9
r() { restic -q --retry-lock 10m ${RESTIC_SFTP_ARGS:+-o "sftp.args=$RESTIC_SFTP_ARGS"} "$@"; }
in_use() { mountpoint -q "$DISKS/$1" || losetup -j "$PEOPLE/$1.img" | grep -q .; }

save() {
  local bad=0 id file person image list=$STATE/images
  for id in java mod; do
    file=''
    for _ in 1 2 3; do  # the host writes the world out, holds still, and archives it
      file=$(curl -sf -m 300 -X POST -H @<(printf 'x-cbgpu-mc: %s' "$(cat "$MC/control.token")") "http://127.0.0.1:25580/backup/$id" | jq -r '.file // empty') && [ -n "$file" ] && break
      sleep 20
    done
    if [ -z "$file" ]; then echo "$id: no fresh world" >&2; bad=1; continue; fi
    # Unpacked, so that only changed regions travel.
    rm -rf "${STATE:?}/staging/$id"; mkdir -p "$STATE/staging/$id"
    tar -xzf "$MC/backups/$id/$file" -C "$STATE/staging/$id"
    r backup --tag "minecraft-$id" --ignore-ctime --ignore-inode "$STATE/staging/$id" || bad=1
  done
  : > "$list"
  shopt -s nullglob
  for image in "$PEOPLE"/*.img; do
    person=$(basename "$image" .img)
    if in_use "$person"; then r backup --tag isaac-live "$DISKS/$person" || bad=1; else echo "$image" >> "$list"; fi
  done
  if [ -s "$list" ]; then
    r backup --tag isaac --files-from-verbatim "$list" || bad=1
    # Opened while it was being read: that copy may be torn, so its files are copied as well.
    while read -r image; do person=$(basename "$image" .img); if in_use "$person"; then r backup --tag isaac-live "$DISKS/$person" || bad=1; fi; done < "$list"
  fi
  local -a more=()
  for file in "$MC"/{jars,playit,addresses.json,web.env,control.token} "$MC"/servers/*/{*.properties,*.json,*.yml,config,plugins,mods} \
    "$H"/{.cloudflared,.cbgpu-pc,.cbgpu-gpu,.config/systemd/user,CBGPU-web,cbgpu-isaac} /etc/cbgpu-ops /etc/systemd/system /etc/ssh/sshd_config.d /etc/sudoers.d /opt/cbgpu; do [ ! -e "$file" ] || more+=("$file"); done
  r backup --tag settings --exclude node_modules --exclude '.next*' --exclude '*.log' --exclude '*.sock' --exclude "$RESTIC_PASSWORD_FILE" "${more[@]}" || bad=1
  r forget --group-by tags --keep-last 4 --keep-daily 14 --keep-weekly 8 --keep-monthly 6 || bad=1
  if [ "$(date +%u)" = 7 ] && [ "$(date +%H)" -lt 6 ]; then r prune --max-unused 10% || bad=1; r check --read-data-subset=5% || bad=1; fi
  [ $bad = 0 ] || exit 1
  date +%s > "$STATE/offsite.ok.new"; mv "$STATE/offsite.ok.new" "$STATE/offsite.ok"; echo 'backup done'
}

check() {
  local to id image copy mnt
  to=$(mktemp -d "$STATE/restore.XXXXXX"); mnt=$to/mnt; mkdir "$mnt"
  trap 'mountpoint -q "'"$mnt"'" && umount "'"$mnt"'"; rm -rf "'"$to"'"' EXIT
  for id in java mod; do
    r restore latest --tag "minecraft-$id" --target "$to/$id"
    diff -r "$STATE/staging/$id" "$to/$id$STATE/staging/$id"   # the very bytes that were sent
    /usr/bin/python3 -I "$(dirname "$0")/check-world.py" "$to/$id$STATE/staging/$id"
    rm -rf "${to:?}/$id"
  done
  if r snapshots --tag isaac --json | jq -e 'length > 0' >/dev/null; then
    r restore latest --tag isaac --target "$to/isaac" --sparse
    for copy in "$to/isaac$PEOPLE"/*.img; do
      e2fsck -fn "$copy" >/dev/null || { echo "damaged copy: $(basename "$copy")" >&2; exit 1; }
      mount -o loop,ro,noload,nosuid,nodev,noexec "$copy" "$mnt"
      echo "isaac disk ok: $(find "$mnt" -xdev -type f | wc -l) files, $(du -shx "$mnt" | cut -f1)"
      find "$mnt" -xdev -type f -exec cat {} + >/dev/null
      umount "$mnt"
      image=$PEOPLE/$(basename "$copy")
      if [ -f "$image" ] && [ "$(stat -c %Y "$image")" = "$(stat -c %Y "$copy")" ] && ! in_use "$(basename "$copy" .img)"; then cmp "$image" "$copy"; echo 'identical to the original'; fi
    done
  fi
  r restore latest --tag settings --target "$to/settings" --include "$MC/playit" --include "$H/.cloudflared"
  [ -s "$to/settings$MC/playit/playit.toml" ]; echo 'settings ok'
  date +%s > "$STATE/restore.ok.new"; mv "$STATE/restore.ok.new" "$STATE/restore.ok"; echo 'restore test passed'
}
case ${1:-save} in save) save ;; test) check ;; *) echo 'save or test' >&2; exit 2 ;; esac
