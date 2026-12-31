#!/usr/bin/env bash
# Assemble all native packages from the verified, unmodified Electron directory.
set -euo pipefail
export LC_ALL=C TZ=UTC
umask 022
cd "$(dirname "$0")/.."
[[ $(uname -sm) == "Linux x86_64" ]]
name=asterquire-studio
version=$(node -p 'require("./package.json").version')
# Only map channels for which the native sort order is tested.
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-(alpha|beta|rc)(\.[0-9]+)?)?$ ]] || exit 1
archver=${version/-/}
native=${version/-/\~}
export SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct)}
[[ $SOURCE_DATE_EPOCH =~ ^[0-9]+$ ]]
out="$PWD/out/Asterquire-Studio-$version-linux-x64"
work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/asterquire-package.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
# Inspect only the locally built AppImage, never a downloaded release.
test -x "$out.AppImage"
(
  cd "$work"
  "$out.AppImage" --appimage-extract "$name.desktop"
  desktop-file-validate "squashfs-root/$name.desktop"
  grep -Fxq "Exec=AppRun %U" "squashfs-root/$name.desktop"
)
root=$work/root
app=$root/opt/$name
marker=$app/resources/install-source
desktop=usr/share/applications/$name.desktop
icon=usr/share/icons/hicolor/512x512/apps/$name.png
maintainer='r3xdj <75986581+r3xdj@users.noreply.github.com>'
url=https://github.com/r3xdj/asterquire-studio
summary='Desktop writing studio for Asterquire Theme and Astro'
mkdir -p "$app"
cp -a out/linux-unpacked/. "$app/"
test ! -e "$marker"
install -Dm644 LICENSE "$root/usr/share/licenses/$name/LICENSE"
install -Dm644 "$app/resources/asterquire.png" "$root/$icon"
mkdir -p "$root/usr/share/applications"
cat > "$root/$desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Asterquire Studio
Comment=$summary
Exec=/opt/$name/$name
Icon=$name
Terminal=false
Categories=Office;WordProcessor;
StartupWMClass=$name
EOF
desktop-file-validate "$root/$desktop"
# Never follow links or grant special permissions to the bundled sandbox helper.
[[ -z $(find "$root" ! -type d ! -type f -print -quit) ]]
chmod -R u=rwX,go=rX "$root"
stamp() { find "$root" -exec touch -d "@$SOURCE_DATE_EPOCH" {} +; }
size() { du --apparent-size --bytes -s "$root/opt" "$root/usr" | awk '{s+=$1} END {print s}'; }

echo pacman > "$marker"
cat > "$root/.PKGINFO" <<EOF
pkgname = $name
pkgbase = $name
pkgver = $archver-1
pkgdesc = $summary
url = $url
builddate = $SOURCE_DATE_EPOCH
packager = $maintainer
size = $(size)
arch = x86_64
license = MIT
EOF
for dep in alsa-lib at-spi2-core gtk3 libdrm libxss mesa nss git github-cli npm; do
  echo "depend = $dep" >> "$root/.PKGINFO"
done
stamp
(
  cd "$root"
  bsdtar --uid 0 --gid 0 --format=mtree --options='!all,use-set,type,uid,gid,mode,time,size,sha256' \
    -cf - .PKGINFO opt usr | gzip -n > .MTREE
  tar --sort=name --format=gnu --mtime="@$SOURCE_DATE_EPOCH" --owner=0 --group=0 --numeric-owner \
    -cf - .PKGINFO .MTREE opt usr | zstd -q -T1 -5 > "$out.pkg.tar.zst"
  rm .PKGINFO .MTREE
)

echo deb > "$marker"
mkdir "$root/DEBIAN"
cat > "$root/DEBIAN/control" <<EOF
Package: $name
Version: $native-1
Section: editors
Priority: optional
Architecture: amd64
Maintainer: $maintainer
Homepage: $url
Installed-Size: $(( ($(size) + 1023) / 1024 ))
Depends: libgtk-3-0, libnss3, libasound2, libgbm1, libdrm2, libxss1, libxkbcommon0, libatk-bridge2.0-0, libnotify4, git, gh, npm
Description: $summary
EOF
stamp
dpkg-deb --root-owner-group -Zgzip -z6 --build "$root" "$out.deb"
rm "$root/DEBIAN/control"
rmdir "$root/DEBIAN"

echo rpm > "$marker"
stamp
export STUDIO_ROOT="$root"
cat > "$work/studio.spec" <<EOF
%global __os_install_post %{nil}
%global _build_id_links none
%global _buildhost localhost
%global use_source_date_epoch_as_buildtime 1
%global _rpmformat 4
%global _binary_payload w5.zstdio
Name: $name
Version: $native
Release: 1
Summary: $summary
License: MIT
URL: $url
BuildArch: x86_64
AutoReqProv: no
Requires: gtk3, nss, alsa-lib, mesa-libgbm, libdrm, libXScrnSaver, libxkbcommon, at-spi2-atk, libnotify, git, gh, npm

%description
$summary

%install
mkdir -p "%{buildroot}"
cp -a "\$STUDIO_ROOT/." "%{buildroot}/"

%files
%defattr(-,root,root,-)
/opt/$name
/$desktop
/$icon
/usr/share/licenses/$name
EOF
rpmbuild --quiet --define "_topdir $work" --define "_tmppath $work" --define "_dbpath $work/rpmdb" -bb "$work/studio.spec"
cp "$work/RPMS/x86_64/$name-$native-1.x86_64.rpm" "$out.rpm"

# Compare every installed file with the same staged tree, including notices and runtime.
for kind in pacman deb rpm; do
  dest=$work/$kind
  mkdir "$dest"
  case $kind in
    pacman)
      bsdtar -xOf "$out.pkg.tar.zst" .PKGINFO > "$work/info"
      for field in "pkgname = $name" "pkgver = $archver-1" "arch = x86_64"; do
        grep -Fxq "$field" "$work/info"
      done
      bsdtar -xf "$out.pkg.tar.zst" -C "$dest" --exclude .PKGINFO --exclude .MTREE
      ;;
    deb)
      [[ $(dpkg-deb -f "$out.deb" Package) == "$name" ]]
      [[ $(dpkg-deb -f "$out.deb" Version) == "$native-1" ]]
      [[ $(dpkg-deb -f "$out.deb" Architecture) == amd64 ]]
      dpkg-deb -x "$out.deb" "$dest"
      ;;
    rpm)
      [[ $(rpm --dbpath "$work/rpmdb" -qp --qf '%{NAME} %{VERSION}-%{RELEASE} %{ARCH}' "$out.rpm") == "$name $native-1 x86_64" ]]
      rpm2cpio "$out.rpm" | bsdtar -xf - -C "$dest"
      ;;
  esac
  echo "$kind" > "$marker"
  diff -qr "$root" "$dest"
  test -x "$dest/opt/$name/$name"
  test -x "$dest/opt/$name/resources/runtime/node"
  rm -rf -- "$dest"
  echo "$kind payload verified"
done
