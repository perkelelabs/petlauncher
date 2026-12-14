# Installation

petlauncher installs for one user, with no root. The target is GNOME Shell 46 on Wayland (Ubuntu 24.04).

## Install a release

Requirements: Ubuntu 24.04 on x86_64 with GNOME Shell 46. The extension of petlauncher is for this version only. The program uses GTK 4.14 and libadwaita 1.5 (the packages `libgtk-4-1` and `libadwaita-1-0`), which the Ubuntu desktop has.

Download `petlauncher-X.Y.Z-linux-x86_64.tar.gz` from https://github.com/pre/petlauncher/releases, then:

```sh
tar -xf petlauncher-X.Y.Z-linux-x86_64.tar.gz
petlauncher-X.Y.Z/scripts/install.sh
```

The archive has the built program, so the script builds nothing.

## Install from the source code

Requirements:

- Rust and cargo.
- The packages `libgtk-4-dev` and `libadwaita-1-dev` (GTK 4.14 and libadwaita 1.5).
- The package `jq`. The script writes the version of the extension with it.
- GNOME Shell 46.

```sh
scripts/install.sh
```

In a git checkout the script builds the release binary first.

## Installed items

The script installs four items below the prefix `~/.local`:

| Item | Path |
|---|---|
| The program | `~/.local/bin/petlauncher` |
| The icon | `~/.local/share/icons/hicolor/scalable/apps/pet.repo.Petlauncher.svg` |
| The desktop entry | `~/.local/share/applications/pet.repo.Petlauncher.desktop` |
| The GNOME Shell extension | `~/.local/share/gnome-shell/extensions/petlauncher@repo.pet` |

`scripts/install.sh --prefix DIR` installs below a different prefix, for example a directory below `$HOME/tmp` for a test. The prefix must have no spaces.

From a git checkout, the script writes `git-<commit>` to `version-name` in the `metadata.json` of the installed extension. The extension apps show it as the version. The files of a release have the release version there, see [release.md](release.md). GNOME Shell reads `metadata.json` at login, so a new version shows after the next login.

The script changes no settings. On a first install, it prints the steps that you do by hand:

1. Log out and log in, so that GNOME Shell finds the new extension.
2. Enable the extension: `gnome-extensions enable petlauncher@repo.pet`
3. Start petlauncher one time: `~/.local/bin/petlauncher`, or select petlauncher in the applications of GNOME.

## First start

At the first start petlauncher does these things:

- **Global key (R4).** When GNOME has no custom shortcut of petlauncher, petlauncher writes the custom shortcut "Show petlauncher" with the key of the setting `hotkey` (initial value Super+Space) and the command `<path to petlauncher> toggle` (using the path of the running executable, falling back to `petlauncher toggle`). It writes the shortcut only when no other GNOME key binding has the key. petlauncher never changes a different key binding.
- **Conflict.** When a different key binding has the key, petlauncher writes nothing and the launcher window shows a notice with the names of the bindings. GNOME gives Super+Space to "Switch to next input source" (section Typing) by default. Select "Open Global Key Settings" in the notice: the settings window shows the Global Key page. Its button opens a dialog that shows each binding with the key and a button that removes the key from that binding. Then select Set. Or press a different key in the dialog. Open the launcher, for example with the top bar icon.
- **One time only.** After the shortcut is written, petlauncher writes the file `~/.local/state/petlauncher/global-key-installed`. While the file exists, petlauncher does not write the shortcut again. Thus a key that you remove in GNOME Settings stays removed. Delete the file to do the first installation again at the next start.
- **Start at login (R3).** With "Run in background" on, petlauncher writes `~/.config/autostart/pet.repo.Petlauncher.desktop` with the path of the program and `--hidden`, and starts at each login with no window. With the setting off, petlauncher removes the file.

Because the global key uses the path of the running executable (for example `~/.local/bin/petlauncher toggle`), it works even when `~/.local/bin` is not in the `PATH` of `gsd-media-keys`.

## Update

```sh
scripts/install.sh && scripts/restart.sh
```

In a git checkout, `just install-replace` runs the same two scripts. For a release, run them from the directory of the new archive. `scripts/restart.sh` stops the running petlauncher (`gapplication action pet.repo.Petlauncher quit`) and waits until it stops. Then it starts `~/.local/bin/petlauncher --hidden`, as at login. The new program writes its log to the journal with the name `pet.repo.Petlauncher.desktop`, as at login. With "Run in background" off, the new program stops at once, and the script gives an error. A change of the extension has effect after the next log in; `scripts/install.sh` prints a note when an update changes the extension.

## Uninstall

```sh
scripts/uninstall.sh
```

The script removes the four installed items and the autostart file. It keeps the settings (`~/.config/petlauncher`), the cache (`~/.cache/petlauncher`) and the state (`~/.local/state/petlauncher`). It changes no GNOME settings. Do these steps by hand:

1. Quit petlauncher with its top bar menu.
2. Disable the extension: `gnome-extensions disable petlauncher@repo.pet`, then log out and log in.
3. Remove the custom shortcut "Show petlauncher" in GNOME Settings > Keyboard > View and Customize Shortcuts > Custom Shortcuts.
