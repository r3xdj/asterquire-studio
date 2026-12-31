#!/usr/bin/env bash
set -euo pipefail
# Keep the release mapping in sync with scripts/linux-packages.sh.
prev=''
for version in 0.0.9 0.1.0-alpha 0.1.0-beta 0.1.0-beta.2 0.1.0-beta.10 0.1.0-rc.1 0.1.0 0.1.1; do
  if [[ -n $prev ]]; then
    [[ $(vercmp "${prev/-/}-1" "${version/-/}-1") == -1 ]]
    left=${prev/-/\~}
    right=${version/-/\~}
    dpkg --compare-versions "$left-1" lt "$right-1"
    [[ $(rpm --eval "%{lua:print(rpm.vercmp('$left-1','$right-1'))}") == -1 ]]
  fi
  prev=$version
done
echo 'Arch, Debian and RPM version ordering verified'
