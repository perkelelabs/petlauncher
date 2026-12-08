# GNOME Shell extension

The extension `petlauncher@repo.pet` is the GNOME part of petlauncher. It does three things on GNOME Shell 46 on Wayland:

1. It puts the launcher window at the center of the monitor with the pointer, each time the window shows (R11). The query line has the same place for each height of the window.
2. It shows the petlauncher icon in the top bar (R3, "Show tray icon").
3. It activates running applications and launches applications through GNOME Shell (`Shell.AppSystem`, ADR 0011), so existing windows are focused instead of opening duplicate windows or triggering focus-stealing-prevention notifications.

On GNOME Wayland an application cannot set the position of its own window, and this desktop has no `StatusNotifierWatcher` for a tray icon. Thus these two functions are in the extension. The core of petlauncher does not know about the extension.

The files are in `gnome/extension/`. The [README](../gnome/extension/README.md) there lists them.

## Contract for the program

The program must obey this contract. The extension finds the program and its launcher window only through these values.

### Application and windows

| Subject | Requirement |
|---|---|
| Application ID | `pet.repo.Petlauncher`, given to `GtkApplication` (or `AdwApplication`). GTK then gives the same value as the Wayland application ID of each window of the application. |
| D-Bus | The application registers on the session bus, which is the default of `GApplication`. Do not use `NON_UNIQUE`. The bus name is `pet.repo.Petlauncher` and the object path is `/pet/repo/Petlauncher`. |
| Launcher window | A window of the application (`set_application`), for example `AdwApplicationWindow`. |
| Launcher title | Exactly `petlauncher`. Set it before the first show, and do not change it. |
| Other windows | The settings window, the dictionary window and all other windows must never have the title `petlauncher`. A title such as `petlauncher Settings` is permitted: the extension compares the full title. |
| Show | From the hidden state, `set_visible(true)` on the launcher window, not `present()`. With no activation token, `present()` asks Mutter for a new token, and Mutter shows the busy pointer until the activation. The extension activates the window at the map. A show while the window shows already uses `present()`, which brings it to the front. Do not try to set a position. |
| Hide | `set_visible(false)`, as in the test. GTK 4 then removes the window from Mutter, and each show makes a new window in Mutter. The extension moves each new window. |
| Size | Give the launcher its width (R5, initial value 750) and its height before the show. The extension does not change the size. |
| Collapsed height | With no rows, the launcher is 64 logical pixels high. This is `COLLAPSED_HEIGHT` in `launcher.js` and in `crates/petlauncher/src/window.rs`: change the two together. The extension puts the top of the launcher where a launcher of this height is at the center of the work area. Thus the query line has the same place for each height of the window, and a launcher that shows with a kept query and its rows (R9) goes down from it. |
| Size change after the show | The window grows downward: Mutter keeps the top left corner, also after a move by the owner. The extension does not move the window again. |
| Move | The owner can move the launcher with the mouse (a `GtkWindowHandle` in the program). A show with the kept query of R9 opens at the moved place (ADR 0009). After a move the extension calls `launcher-moved` with the place, and the program shows its pin button. |
| Window state | The launcher is not maximized and not full screen. |
| Focus | The program does not need to ask for the focus. The extension activates the launcher window when it shows. |

### D-Bus actions

The program adds these actions to the application, for example with `gio::SimpleAction` and `app.add_action()`. GTK names them `app.show` and so on in the program. `GApplication` exports them on D-Bus without the `app.` prefix, in the interface `org.gtk.Actions` at `/pet/repo/Petlauncher`.

| Action | Parameter | State | Function |
|---|---|---|---|
| `show` | none | none | Show the launcher window. When it shows already, nothing changes. |
| `settings` | none | none | Show the settings window. |
| `quit` | none | none | Stop the process, also when "Run in background" is on. |
| `tray-icon` | none | boolean | The value of the setting `show_tray_icon`. Make the action disabled, so that nobody can activate it. Change its state each time the setting changes, also after a change of `settings.toml` in an editor (R18). |
| `window-position` | none | `(sdd)` | ADR 0009: the setting `window_position` (`top`, `upper-quarter`, `upper-third`, `center`, `lower-third`, `lower-quarter`, `bottom` or `custom`) and the fractions of `custom_position`, `0` when there is none. `custom` with no place gives `center`. Make the action disabled. Change its state after each change of `settings.toml`. |
| `launcher-moved` | `(dd)` | none | ADR 0009: the extension calls it after a move of the launcher by the owner, with the place as fractions of the work area of the monitor of the window: the horizontal center of the window and the top of the frame. The program shows the pin button, which writes the place to `settings.toml`. |
| `kept-query-until` | none | int64 | ADR 0009: the wall-clock time in microseconds since 1970 until which a show of the launcher has the kept query of R9. `0`: no kept query. `-1`: no time limit. Make the action disabled. Change its state after each hide and after each change of `settings.toml`, but not at a show, because the extension reads it at the map. |

A sketch in Rust with gtk-rs. It was not compiled:

```rust
let tray_icon = gio::SimpleAction::new_stateful(
    "tray-icon",
    None,
    &settings.show_tray_icon.to_variant(),
);
tray_icon.set_enabled(false);
app.add_action(&tray_icon);
// After each change of the settings:
tray_icon.set_state(&settings.show_tray_icon.to_variant());
```

The global key (R4) does not use the extension. It runs `petlauncher toggle`, which the program forwards to the running instance.

To check the program by hand:

```sh
gdbus call --session --dest pet.repo.Petlauncher --object-path /pet/repo/Petlauncher \
    --method org.gtk.Actions.Describe tray-icon
gdbus call --session --dest pet.repo.Petlauncher --object-path /pet/repo/Petlauncher \
    --method org.freedesktop.Application.ActivateAction show '[]' '{}'
```

## Method

### Position of the launcher window

1. The extension connects to the signal `map` of `global.window_manager`. GNOME Shell emits it after the first buffer of a window, and before it paints the window for the first time.
2. In the signal, the extension accepts the window only when its Wayland application ID (`get_wm_class()`) is `pet.repo.Petlauncher` and its title is `petlauncher`.
3. When the owner moved the launcher in an earlier show, and the state of `kept-query-until` is later than the wall clock (`queryKept`), the extension puts the query line at the moved place (`linePosition` in `launcher.js`, ADR 0009) and continues at step 5. A launcher that does not fit at that place moves into the work area. When the show has no kept query, or the query line at the moved place is not fully in a work area, the extension forgets the moved place.
4. Else it gets the monitor with the pointer (`global.display.get_current_monitor()`) and the work area of that monitor. The work area is the monitor without the top bar. It calculates the top left corner of the frame (`launcherPosition` in `launcher.js`) for the state of `window-position` (`positionSetting`). The query line is where a launcher with the collapsed height is at the place of the setting: `EDGE_MARGIN` (24 pixels) below the top of the work area for `top`, with its center at one quarter, one third, one half, two thirds and three quarters of the height for `upper-quarter`, `upper-third`, `center`, `lower-third` and `lower-quarter`, with its bottom `EDGE_MARGIN` above the bottom of the work area for `bottom`, and at the fraction `y` of the height for `custom`. An unknown name gives `center`. The rows go down from the query line, so the top of the frame is the top of the query line. Below the center, for `lower-third`, `lower-quarter` and `bottom`, the rows go up from the query line, so the bottom of the frame is the bottom of the query line (`rowsAbove`, ADR 0010). The frame is at the horizontal center of the work area, or for `custom` its center is at the fraction `x` of the width. A launcher that does not fit moves into the work area. The calculation rounds a half pixel down. The frame stays in the work area when it fits; when the window is larger than the work area, the top left corner stays in the work area.
5. It moves the window with `move_frame()`. The size does not change, so Mutter does the move at once.
6. It activates the window with `Main.activateWindow()`.
7. While the rows are above the query line, the extension follows the signal `size-changed` of the window. At each change of the height it moves the window, so that the query line keeps its place (`linePosition`). Mutter keeps the top of a window that changes its size.

The extension remembers a move at the signal `grab-op-end` of `global.display`, when the query line is not at the place that the extension gave it. It remembers the place of the query line (`queryLine`), at the top of the frame or at its bottom with the rows above, so that the query line stays there when the rows change. It then calls `launcher-moved` with the place of the query line as fractions of the work area of the monitor of the window (`relativePlace`), and the program shows its pin button. A pinned place opens with the same fractions on each monitor.

Why not earlier: at the signal `window-created`, the title and the application ID of a GTK 4 window are still empty (measured, see the test results). GTK sends them after Mutter makes the window.

Why the title: the settings window and the dictionary window have the same application ID as the launcher. The title is a value that the program sets for each window, and the test shows that it is available at `map`. Alternatives that were not selected:

- The GTK window object path `/pet/repo/Petlauncher/window/N` of a `GtkApplicationWindow`. The number `N` depends on the order in which the program makes its windows, so the contract would be unclear.
- A D-Bus method in which the program tells the extension which window to move. This needs a D-Bus interface of its own in the program and a handshake in the extension. The title gives the same result with no code in the program.

### Monitor that the owner uses

The extension uses the monitor with the pointer. In Mutter terms this is `meta_display_get_current_monitor()`, which gives the logical monitor at the pointer position. Reasons:

- The owner's Ulauncher setting was `mouse-pointer-monitor`.
- Mutter puts each new window on the monitor with the pointer (measured, see the baseline). Thus the extension moves the launcher only inside one monitor. The window does not go to a monitor with a different scale.
- A click on the top bar icon shows the launcher on the monitor of the top bar, where the pointer is.
- The pointer is always on a monitor. A focused window is not always there, for example on an empty desktop or when the launcher has the focus.

The alternative is the monitor of the focused window (`global.display.focus_window.get_monitor()`). It is a change of one line in `extension.js`.

### Tray icon

- The extension watches the bus name `pet.repo.Petlauncher` with `Gio.bus_watch_name()`. It does not start the program.
- When the name has an owner, the extension reads the actions of that owner with `Gio.DBusActionGroup`. The group follows the changes of the actions through the signal `org.gtk.Actions.Changed`.
- The icon shows only when the name has an owner and the state of `tray-icon` is true. When the program stops, or the program does not have the action, the icon does not show.
- A click with the primary button calls `show`. A click with a different button, or a touch, opens the menu: "Show petlauncher", "Settings", a separator, "Quit". The menu items call `show`, `settings` and `quit`.
- The icon is `system-search-symbolic` from the icon theme. A petlauncher icon can replace it later.

### Extension D-Bus interface (ADR 0011)

The extension exports the interface `pet.repo.Petlauncher.Extension` at `/pet/repo/Petlauncher/Extension` on the session bus (bus name `org.gnome.Shell`):

| Method | Arguments | Result | Function |
|---|---|---|---|
| `ActivateApp` | `s desktop_id` | `b activated` | Looks up `desktop_id` in `Shell.AppSystem`. When the application has open windows, focuses the first window with `Main.activateWindow` and returns `true`. When it has no open windows, launches it with `app.launch(0, -1, Shell.AppLaunchGpu.APP_PREF)` and returns `true`; for a GNOME Settings panel entry (`gnome-control-center <panel>`), also focuses the open window of `org.gnome.Settings.desktop` if Settings is already running. Returns `false` when the entry is unknown or launching fails, so the program falls back to GIO. |

### Disable

GNOME disables the extensions when the screen locks. `disable()` unexports `/pet/repo/Petlauncher/Extension`, removes the icon, stops the bus name watch and disconnects the signals `map` and `grab-op-end`.

## Test

### How to run

```sh
gjs -m gnome/extension/test/test-launcher.js
gnome/extension/test/nested-test.sh --out DIR                  # monitors 3008x1692 and 1920x1200 at scale 1
gnome/extension/test/nested-test.sh --owner-layout --out DIR   # 6016x3384 at scale 2, 2880x1800 at scale 1.5
gnome/extension/test/nested-test.sh --no-animations --out DIR  # enable-animations false
gnome/extension/test/nested-test.sh --no-extension --out DIR   # baseline with no extension
gnome/extension/test/nested-test.sh --program target/release/petlauncher --out DIR  # the real program
gnome/extension/test/nested-test.sh --program target/release/petlauncher \
    --steps gnome/extension/test/move-steps.sh --out DIR                   # a moved launcher
```

`nested-test.sh` starts a separate GNOME Shell with `gnome-shell --headless --wayland --no-x11` and one `--virtual-monitor` for each monitor. It shows nothing on the desktop. It isolates the test shell from the session of the user:

- a new session bus (`dbus-run-session`) and a fake system bus, so that the test shell cannot reach logind, UPower or NetworkManager,
- its own `HOME`, `XDG_RUNTIME_DIR` and XDG directories below `$HOME/tmp`,
- `GSETTINGS_BACKEND=keyfile`, with the extension enabled only in that key file.
- The services that the private bus starts, for example the portal backends, get the display of the test shell. Thus libadwaita reads the light or dark style through the Settings portal.

The script installs the extension in the test `HOME`, starts `test/fake-petlauncher.js` (a gjs GTK 4 stand-in for the program with the same application ID, windows and actions), and does the test steps. `test/shell-probe.js` runs in the test shell as its automation script. It moves a virtual pointer, clicks, types with a virtual keyboard, reads the clipboard, and records for each window: its creation, each move and size change, the map, and each frame that a monitor paints while the window is visible. `test/analyse.sh` makes the result table.

With `--program PATH`, the script runs the real program in place of the stand-in, with the steps of `test/program-steps.sh` and `test/acceptance-steps.sh`. `test/program-files.sh` writes a settings directory, recording fixture applications and a tree of test files in the test `HOME`. `test/mock-services.js` owns the names of the file manager, the session manager and the screen saver on the private session bus, and of logind on the fake system bus, and records each call. `test/analyse-program.sh` makes the tables of the query line, the times, the actions and the acceptance steps. [program.md](program.md) gives the results.

The test with `--owner-layout` uses the layout of the owner's monitors: 6016x3384 at scale 2, and 2880x1800 at scale 1.5 at the logical position 3008,234. The live session of the owner uses the logical layout mode (read from `org.gnome.Mutter.DisplayConfig.GetCurrentState`). The test shell starts in the physical layout mode, so the script sets the Mutter feature `scale-monitor-framebuffer` in the test key file for this test.

### Results

Environment: GNOME Shell 46.0, Mutter 46.2, gjs 1.80.2, GTK 4.14.5, Ubuntu 24.04, on 2026-11-26.

Each run writes one evidence directory, with `summary.txt` (the output of `analyse.sh`), `events.json` (the probe records), a `state-<step>.json` for each step, screenshots and the logs. The evidence directories of the runs below are not in the repository. The first runs of the extension had a rule that centered the full height of the window, with a stand-in at 750x48. The later runs have the current position rule and a stand-in at 750x64. The runs of the real program are in [program.md](program.md).

Positions are `x,y` of the top left corner of the window frame, in logical pixels. In the default run the monitors are 0: `0,0 3008x1692` (work area from y 32, below the top bar) and 1: `3008,0 1920x1200`. The stand-in launcher is 750x64, and 750x364 with results.

**Without the extension** (`2026-11-26-stand-in-no-extension`), GNOME puts the launcher near the top left of the monitor with the pointer: `3217,10` on monitor 1 and `2,43` on monitor 0. Each show is a new window in Mutter (window numbers 1, 2, 3 and so on). At `window-created` the title and the application ID of the window are empty.

**With the extension** (`2026-11-26-stand-in-logical-sizes`). "Place of the rule" is the position of `launcherPosition` for the monitor with the pointer:

| Step | Window | Pointer on | Before the move | After the map | Place of the rule | Result |
|---|---|---|---|---|---|---|
| launcher-first-m1 | launcher, first show of the process | 1 | 3217,10 | 3593,568 | 3593,568 | centered |
| launcher-m0 | launcher, shown again | 0 | 2,43 | 1129,830 | 1129,830 | centered |
| launcher-again-m1 | launcher, shown again | 1 | 3217,10 | 3593,568 | 3593,568 | centered |
| launcher-again-m0 | launcher, shown again | 0 | 2,43 | 1129,830 | 1129,830 | centered |
| launcher-tall-m0 | launcher, 750x364 at the show | 0 | 2,98 | 1129,830 | 1129,830 | the same top as with no rows |
| launcher-focus-m0-pointer-m1 | launcher; the focused window (dictionary) is on monitor 0 | 1 | 3217,10 | 3593,568 | 3593,568 | centered on the pointer monitor |
| settings-m1 | `petlauncher Settings` | 1 | 3066,132 | 3066,132 | not for this window | not moved, as required |
| dictionary-m0 | `Dictionary` | 0 | 1,84 | 1,84 | not for this window | not moved, as required |
| late-title-m1 | launcher with its title 100 ms after the show | 1 | 3217,10 | 3217,10 | 3593,568 | not moved: the title must come before the show |
| other-app-m1 | title `petlauncher`, application ID `org.example.Other` | 1 | 3217,10 | 3217,10 | 3593,568 | not moved, as required |
| ext-disabled-m1 | launcher, extension disabled | 1 | 3217,10 | 3217,10 | 3593,568 | not moved: `disable()` works |
| ext-enabled-again-m1 | launcher, extension enabled again | 1 | 3217,10 | 3593,568 | 3593,568 | centered |
| tray-left-click | launcher, primary click on the icon | 0 | 2,43 | 1129,830 | 1129,830 | centered |
| tray-menu-show | launcher, menu item "Show petlauncher" | 0 | 2,43 | 1129,830 | 1129,830 | centered |
| tray-settings | `petlauncher Settings`, menu item "Settings" | 0 | 1,50 | 1,50 | not for this window | shown, not moved |

When the results grow in a shown launcher (step launcher-grown-m1), the frame changes from `3593,568 750x64` to `3593,568 750x364`. The top left corner stays.

**Owner layout** (`2026-11-26-stand-in-owner-layout`, monitor 0 at scale 2, monitor 1 at scale 1.5 at `3008,234`): the same result for each step. On monitor 1 GNOME put the launcher at `3217,244` and the extension moved it to `3593,802`, the place of the rule in the work area `3008,234 1920x1200`. On monitor 0 the positions are the same as in the default run.

**No animations** (`2026-11-26-stand-in-no-animations`): the same positions for each step.

**First frame.** In the three runs with the extension, for each show of the launcher:

- no monitor painted the window before the map,
- the first painted frame had the window at its final position,
- all painted frames had the same window position, so there is no jump.

With the animations on, GNOME plays its open animation: the first frame has an opacity of 33 to 138 (of 255) and a small scale, and the window grows from the bottom center of its final frame. With the animations off, the first frame has the full opacity and the full size 750x64 at the final position.

**Focus.** The launcher had the keyboard focus after each show.

**Tray icon** (default run; the owner layout and the no-animations runs gave the same states):

| Step | Program | `tray-icon` state | Icon |
|---|---|---|---|
| start | not on the bus | | hidden |
| app-started | on the bus | true | shows |
| tray-menu | secondary click on the icon | | menu open: "Show petlauncher", "Settings", separator, "Quit" |
| tray-after-quit | menu item "Quit": the program left the bus | | hidden |
| tray-setting-off | started with the state false | false | hidden |
| tray-setting-on | the program changed the state | true | shows |
| tray-setting-off-again | the program changed the state | false | hidden |
| ext-disabled | extension disabled | | removed from the top bar |
| tray-enabled-again | extension enabled again | true | shows |

The shell logs of all runs have no JavaScript error or warning.

The unit test `test-launcher.js` has 31 tests for the position rules, the rows above the query line, the moved place, the window rule and the icon rule. All pass.

#### Moved launcher (ADR 0009)

`test/move-steps.sh` moves the launcher with the virtual pointer: a press on the search icon, five moves, and a release. Each case runs 3 times. Run with the release build on 2026-11-26: 61 checks, 61 pass. A run on 2026-11-27 added the position `upper-quarter` and the order of the choices of Position in the settings window (Top, Upper quarter, Upper third, Center, Custom): 68 checks, 68 pass. A run on 2026-11-28 added the positions `lower-third`, `lower-quarter` and `bottom`, and the rows above the query line (ADR 0010): 104 checks, 104 pass. The evidence directory of each run is not in the repository. It has `frames.tsv`, `events.json`, the program log and the screenshots `launcher-pin-button.png`, `launcher-pinned-m1.png` and `settings-general-position.png`, and from 2026-11-27 `settings-position-choices.png`. From 2026-11-28 it also has `launcher-bottom-rows.png`, `launcher-bottom-many-rows.png`, the AT-SPI trees of the launcher at `bottom` and `settings-after-bottom-pin.toml`.

| Case | Frame on monitor 0 | Frame on monitor 1 |
|---|---|---|
| `center`, a show with no kept query | `1129,830` | `3593,568` |
| `top` | `1129,56` | `3593,24` |
| `upper-quarter` | `1129,415` | `3593,268` |
| `upper-third` | `1129,553` | `3593,368` |
| `lower-third` | `1129,1106` | `3593,768` |
| `lower-quarter` | `1129,1245` | `3593,868` |
| `bottom` | `1129,1604` | `3593,1112` |
| After a move by 300,-200 | `1429,630` | |
| The next show with the kept query (pointer on monitor 1), and the show after it | `1429,630` | |
| After the query was cleared, or after the keep time of 2 s | `1129,830` | |
| A kept query with no move | | `3593,568` |
| The pin after the move, then a show with no kept query: `custom_position = { x = 0.5997, y = 0.3602 }` | `1429,630` | `3784,432` |

The empty launcher is 750x64. The work areas are `0,32 3008x1660` and `3008,0 1920x1200`. After the pin, the pin button went away and the launcher stayed.

The rows above the query line at `bottom` on monitor 0, where the query line is at y 1604 (the run of 2026-11-28):

- After the query `set`, the frame was `1129,1359 750x309`: its bottom stayed at 1668. The probe recorded each painted frame from the map: the frame heights 64, 309 and 403 (a letter before `set` gave more rows), and one bottom edge of the painted window, 1735. Thus no frame showed the window at a different place. The AT-SPI tree had the query line below the rows and the best row selected as the lowest row. After Up, the second lowest row was selected.
- A show with the kept query opened at `1129,1359 750x309`, and each painted frame had the bottom edge 1735. After the query was cleared, the frame was `1129,1604 750x64`.
- The query `e` gave 12 rows, and the list shows 8. The best row was selected and fully visible, directly above the query line (`launcher-bottom-many-rows.png`).
- A drag by 300,-200 moved the query line from `1129,1604` to `1429,1404`. With fewer letters and more rows, the frame was `1429,1015 750x453`, so the query line stayed at `1429,1404`. The pin wrote `window_position = "custom"`, and the next show with no kept query opened at `1429,1404` with the rows below the query line.

The order of the state and the map: each change of `kept-query-until` came to GNOME Shell 0.9 ms to 1.8 ms after the program set it (21 changes, mean 1.2 ms; the log of the program and the probe use the same monotonic clock). A run with the debug build gave 0.9 ms to 5.0 ms. In these steps each change came 1125 ms or more before the next map of the launcher.

#### Busy pointer

The pointer changed to the busy pointer for a short time at each show of the launcher. `nested-test.sh` starts the test shell with `MUTTER_DEBUG=startup`, so `shell.log` has the lines "Setting busy cursor" and "Setting default cursor". A test with the debug build on 2026-11-26, 3 shows for each path:

| Show | `present()` | `set_visible(true)` |
|---|---|---|
| Top bar icon, action `show`, `petlauncher toggle` | 9 of 9 shows: one startup sequence (an activation token) and the busy pointer for 20 ms to 22 ms | 0 of 9 shows: no startup sequence, no busy pointer |
| The settings window, the dictionary window (not changed) | busy pointer for 21 ms each | busy pointer for 21 ms each |

After the change, the text typed 0.3 s after `petlauncher toggle` was in the query line in 3 of 3 shows, also with no extension: Mutter gave the focus to the new window. A different window took the focus and the launcher hid (`FocusLoss`), and `petlauncher toggle` hid it. `move-steps.sh` checks that no show of the launcher sets the busy pointer, with the top bar icon, the action `show` and `petlauncher toggle`. The evidence directories of these runs are not in the repository.

The move of requirement 7 itself (a test with the debug build): the frame moved from `1129,830` to `1369,650` with the pointer, the launcher kept the focus, and new rows made it higher with the same top left corner. A drag that starts in the entry did not move the window, and a double click on the search icon did not change the frame.

### Limits and things that were not tested

- The test used virtual monitors in a headless GNOME Shell, not the real monitors of the owner. The extension was not installed in the live session.
- The headless frame clock does not run in real time: the 150 ms open animation of GNOME took 12 ms to 36 ms in the records. The evidence for "no jump" is the order of the events: the move comes in the same `map` signal, before the first painted frame, and all painted frames have the same position.
- The nested shell (`gnome-shell --nested --wayland`, X11 backend of Mutter 46.2) starts on this computer, but it is not usable for this test. With `MUTTER_DEBUG_NUM_DUMMY_MONITORS=2` and `MUTTER_DEBUG_DUMMY_MODE_SPECS="1000x563:640x400"` both dummy monitors got the mode 1000x563, and the second mode was not available to `ApplyMonitorsConfig`. The extension moved the launcher at `map` from 124,45 to 125,273, which is the center of monitor 0. But the nested shell did not paint the window in 2 s, and the probe recorded no frame. The cause was not examined. Also, a virtual pointer in the X11 backend can send input to the host display, so the test would not be safe.
- Focus: the window had the focus in all tests, also with no extension. A case where GNOME refuses the focus (the owner types before the window shows) was not tested.
- Keyboard use of the top bar icon (Ctrl+Alt+Tab to the top bar) was not tested.
- When the monitors change while the launcher shows, the extension does not move it.
- `metadata.json` lists GNOME Shell 46 only. Each new GNOME version needs a new test.
- To install the extension, copy `petlauncher@repo.pet/` to `~/.local/share/gnome-shell/extensions/`, log out and log in, then run `gnome-extensions enable petlauncher@repo.pet`. This was not done on this computer.
