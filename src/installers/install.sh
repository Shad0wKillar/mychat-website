#!/bin/sh
# Installs or updates MyChat on Linux and macOS:
#   curl -fsSL {{SITE}}/install.sh | sh
# It downloads the installer for this computer, checks it, and installs it.
# Everything runs from main, so a download cut short does nothing.
set -eu

downloads="${MYCHAT_DOWNLOADS:-{{DOWNLOADS}}}"

say() { printf '%s\n' "$*"; }
fail() {
  printf 'MyChat was not installed. %s\n' "$*" >&2
  exit 1
}
has() { command -v "$1" >/dev/null 2>&1; }

need_root() {
  if [ "$(id -u)" -ne 0 ] && ! has sudo && ! has doas; then
    fail "This step needs administrator rights, and neither sudo nor doas is available."
  fi
}

# With sudo, files meant for this account would go to root's or could not be updated later.
refuse_sudo() {
  [ "$(id -u)" -ne 0 ] || [ -z "${SUDO_USER:-}" ] || fail "Run this again without sudo."
}

as_root() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  elif has sudo; then
    sudo "$@"
  else
    doas "$@"
  fi
}

fetch() { # name
  if has curl; then
    curl -fL --retry 3 --progress-bar -o "$work/$1" "$downloads/$1"
  elif has wget; then
    wget -q -O "$work/$1" "$downloads/$1"
  else
    fail "Install curl first."
  fi || fail "$1 could not be downloaded. Check your connection and try again."
}

sha256() {
  if has sha256sum; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1
}

download() { # name; leaves the checked file in $work
  say "Downloading $1"
  fetch SHA256SUMS
  fetch "$1"
  expected=$(awk -v name="$1" '$2 == name { print $1 }' "$work/SHA256SUMS")
  [ -n "$expected" ] || fail "$1 is not in the list of checksums."
  [ "$(sha256 "$work/$1")" = "$expected" ] || fail "The download is damaged. Try again."
}

install_mac() {
  [ "$(sw_vers -productVersion | cut -d . -f 1)" -ge 13 ] || fail "MyChat needs macOS 13 or later."
  # A Terminal running under Rosetta reports x86_64 on an Apple silicon Mac.
  if [ "$machine" = arm64 ] || [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ]; then
    name=MyChat-mac-arm64.dmg
  else
    name=MyChat-mac-x64.dmg
  fi
  refuse_sudo
  if pgrep -x MyChat >/dev/null 2>&1; then fail "Quit MyChat, then run this again."; fi
  download "$name"
  mkdir "$work/disk"
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/disk" "$work/$name" ||
    fail "The downloaded disk image could not be opened. Try again."
  mounted=1
  target=/Applications
  [ -w "$target" ] || { target="$HOME/Applications" && mkdir -p "$target"; }
  # Copied next to the old app first, so a failed copy leaves the old one working.
  partial="$target/.MyChat.new"
  rm -rf "$partial"
  cp -R "$work/disk/MyChat.app" "$partial" || fail "It could not be copied to $target."
  { rm -rf "$target/MyChat.app" && mv "$partial" "$target/MyChat.app"; } ||
    fail "The old version could not be replaced. Move MyChat from $target to the Trash, then run this again."
  say "MyChat is installed. Opening it now."
  open "$target/MyChat.app" || say "Open it from $target."
}

install_appimage() {
  refuse_sudo
  case "$machine" in
    x86_64) name=MyChat-linux-x86_64.AppImage ;;
    *) name=MyChat-linux-arm64.AppImage ;;
  esac
  download "$name"
  data="${XDG_DATA_HOME:-$HOME/.local/share}"
  app="$data/mychat/MyChat.AppImage"
  mkdir -p "$data/mychat" "$data/applications" "$data/icons/hicolor/512x512/apps" "$HOME/.local/bin"
  chmod +x "$work/$name"
  (cd "$work" && "./$name" --appimage-extract 'usr/share/icons/hicolor/512x512/apps/mychat.png' >/dev/null 2>&1) || true
  icon="$work/squashfs-root/usr/share/icons/hicolor/512x512/apps/mychat.png"
  [ ! -f "$icon" ] || cp "$icon" "$data/icons/hicolor/512x512/apps/mychat.png"
  # A new file rather than an overwrite, because the app may be running.
  partial="$app.new"
  { mv "$work/$name" "$partial" && mv "$partial" "$app"; } || fail "It could not be saved in $data/mychat."
  ln -sf "$app" "$HOME/.local/bin/mychat"
  cat >"$data/applications/app.mychat.desktop.desktop" <<ENTRY
[Desktop Entry]
Type=Application
Name=MyChat
Comment=Chat with an AI that can work on this computer
Exec="$app" %U
Icon=mychat
Terminal=false
Categories=Development;
MimeType=x-scheme-handler/mychat;
StartupWMClass=app.mychat.desktop
ENTRY
  if has update-desktop-database; then
    update-desktop-database "$data/applications" >/dev/null 2>&1 || true
  fi
}

install_linux() {
  if ldd --version 2>&1 | grep -qi musl; then
    fail "MyChat needs a system with glibc. This one uses musl."
  fi
  # The app is built on Ubuntu 22.04, and its newest libraries need this version.
  glibc=$(getconf GNU_LIBC_VERSION 2>/dev/null | awk '{ split($2, v, "."); print v[1] * 1000 + v[2] }') || glibc=
  if [ -n "$glibc" ] && [ "$glibc" -lt 2034 ]; then
    fail "This system is too old for MyChat. It needs glibc 2.34, as in Ubuntu 22.04 or Debian 12."
  fi
  # A 32-bit system can run on a 64-bit kernel, which is all that uname shows. Raspberry Pi OS does this.
  if [ "$(getconf LONG_BIT 2>/dev/null || true)" = 32 ]; then
    fail "MyChat needs a 64-bit system. This one is 32-bit."
  fi
  # SteamOS is Arch underneath, but its system folders are read-only.
  # shellcheck source=/dev/null
  system=$(. /etc/os-release 2>/dev/null && printf '%s' "${ID:-}") || system=
  if [ "$system" != steamos ] && [ -d /var/lib/pacman/local ] && has pacman; then
    case "$machine" in
      x86_64) name=MyChat-linux-x64.pacman ;;
      *) name=MyChat-linux-aarch64.pacman ;;
    esac
    need_root
    download "$name"
    say "Installing. Your password may be needed."
    as_root pacman -U --noconfirm "$work/$name" ||
      fail "Update your system with 'sudo pacman -Syu', then run this again."
  elif [ -f /etc/debian_version ] && has apt-get; then
    case "$machine" in
      x86_64) name=MyChat-linux-amd64.deb ;;
      *) name=MyChat-linux-arm64.deb ;;
    esac
    need_root
    download "$name"
    # apt reads the file as its own user, which cannot open a private folder.
    chmod 755 "$work"
    say "Installing. Your password may be needed."
    as_root apt-get install -y --allow-downgrades --reinstall "$work/$name" ||
      fail "Run 'sudo apt-get update', then run this again."
  else
    install_appimage
  fi
  if has mychat; then
    say "MyChat is installed. Open it from your apps menu, or type: mychat"
  else
    say "MyChat is installed. Open it from your apps menu."
  fi
}

main() {
  [ -n "$downloads" ] || fail "There is no published version yet."
  machine=$(uname -m)
  case "$machine" in
    x86_64 | amd64) machine=x86_64 ;;
    arm64 | aarch64) machine=arm64 ;;
    *) fail "There is no version for this processor ($machine)." ;;
  esac
  work=$(mktemp -d) || fail "A temporary folder could not be made."
  mounted=
  partial=
  trap '[ -z "$mounted" ] || hdiutil detach -quiet "$work/disk" || true; rm -rf "$work" ${partial:+"$partial"}' EXIT
  trap 'exit 1' HUP INT TERM
  case "$(uname -s)" in
    Darwin) install_mac ;;
    Linux) install_linux ;;
    *) fail "Use the Windows installer from {{SITE}}" ;;
  esac
}

main
