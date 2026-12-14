#!/usr/bin/env bash
# Installs petlauncher for the current user, with no root. In a git checkout
# it builds the program first. In a release archive it installs the built
# program in bin/, and needs no Rust.
#
# Usage: scripts/install.sh [--prefix DIR]      (default: ~/.local)
#
# It installs:
#   DIR/bin/petlauncher                                    the program
#   DIR/share/icons/hicolor/scalable/apps/pet.repo.Petlauncher.svg  the icon
#   DIR/share/applications/pet.repo.Petlauncher.desktop    the desktop entry
#   DIR/share/gnome-shell/extensions/petlauncher@repo.pet  the GNOME Shell extension
#
# It changes no settings: it does not start petlauncher, does not enable the
# extension and writes no GNOME shortcut. On a first install it prints the
# steps that you do by hand; on an update it notes when the extension changed.
# docs/install.md describes the steps.
set -euo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
uuid=petlauncher@repo.pet
prefix=$HOME/.local

usage() {
    sed -n '2,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
    case "$1" in
    --prefix) prefix=$2; shift 2 ;;
    -h | --help) usage; exit 0 ;;
    *) echo "unknown argument: $1" >&2; usage >&2; exit 2 ;;
    esac
done
prefix=$(realpath -m "$prefix")
# The path goes into the Exec key of the desktop entry with no quotes.
if [[ $prefix =~ [^A-Za-z0-9_./+-] ]]; then
    echo "use a prefix with no spaces or special characters: $prefix" >&2
    exit 2
fi

bin=$prefix/bin
icon=$prefix/share/icons/hicolor/scalable/apps/pet.repo.Petlauncher.svg
applications=$prefix/share/applications
extensions=$prefix/share/gnome-shell/extensions

extension_changed() {
    if ! diff -rq -x metadata.json "$extensions/$uuid" "$repo/gnome/extension/$uuid" >/dev/null; then
        return 0
    fi
    if command -v jq >/dev/null; then
        [[ $(jq -S 'del(."version-name")' "$extensions/$uuid/metadata.json") != \
            $(jq -S 'del(."version-name")' "$repo/gnome/extension/$uuid/metadata.json") ]]
        return
    fi
    ! diff -q \
        <(grep -v '"version-name"' "$extensions/$uuid/metadata.json") \
        <(grep -v '"version-name"' "$repo/gnome/extension/$uuid/metadata.json") >/dev/null
}

already_installed=no
extension_updated=no
if [[ -x $bin/petlauncher && -f $extensions/$uuid/metadata.json ]]; then
    already_installed=yes
    if extension_changed; then
        extension_updated=yes
    fi
fi

# A release archive has the built program in bin/ and no Cargo.toml.
if [[ -f $repo/Cargo.toml ]]; then
    command -v jq >/dev/null || { echo "install jq first: sudo apt install jq" >&2; exit 2; }
    cargo build --release -p petlauncher --manifest-path "$repo/Cargo.toml"
    program=$repo/target/release/petlauncher
else
    program=$repo/bin/petlauncher
fi

install -D -m 755 "$program" "$bin/petlauncher"

install -D -m 644 "$repo/data/pet.repo.Petlauncher.svg" "$icon"
# A new time of the theme directory makes GNOME read the icons again.
touch "$prefix/share/icons/hicolor"

mkdir -p "$applications"
cat >"$applications/pet.repo.Petlauncher.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=petlauncher
Comment=Find and start applications, files, calculations and shortcuts
Exec=$bin/petlauncher
Icon=pet.repo.Petlauncher
Terminal=false
Categories=Utility;
StartupNotify=false
EOF

mkdir -p "$extensions"
rm -rf "${extensions:?}/$uuid"
cp -r "$repo/gnome/extension/$uuid" "$extensions/"

# The release workflow writes the release version to version-name. An install
# from a git checkout gets git-<commit>, so the extension apps show the build.
# The Cargo.toml test keeps the version of a release archive that is extracted
# below a git repository.
if [[ -f $repo/Cargo.toml ]] && commit=$(git -C "$repo" rev-parse --short HEAD 2>/dev/null); then
    metadata=$extensions/$uuid/metadata.json
    jq --arg v "git-$commit" '. + {"version-name": $v}' "$metadata" >"$metadata.tmp"
    mv "$metadata.tmp" "$metadata"
fi

echo
echo "Installed:"
echo "  $bin/petlauncher"
echo "  $icon"
echo "  $applications/pet.repo.Petlauncher.desktop"
echo "  $extensions/$uuid"
if [[ $already_installed == no ]]; then
    echo
    cat <<EOF
Do these steps by hand:
  1. Log out and log in, so that GNOME Shell finds the new extension.
  2. Enable the extension:
       gnome-extensions enable $uuid
  3. Start petlauncher one time:
       $bin/petlauncher
     At its first start petlauncher writes the GNOME custom shortcut
     "Show petlauncher" with Super+Space, when no other GNOME key binding
     has that key. If one has it, the launcher shows which binding has the
     key and where GNOME Settings shows it. Remove the key there, then open
     the launcher again.
  4. With "Run in background" on, petlauncher starts at each login.
EOF
elif [[ $extension_updated == yes ]]; then
    echo
    echo "Note: the GNOME Shell extension changed. Log out and log in to load it."
fi
