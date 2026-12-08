# The GNOME Shell extension activates applications through a D-Bus method

Status: accepted. Extends ADR 0005 with a D-Bus method on the extension for application activation.

Launching a `.desktop` file directly with GIO always spawns a new window for multi-window applications such as Firefox, and for D-Bus-activatable or Flatpak applications such as Telegram it can trigger GNOME's "is ready" focus-stealing-prevention notification instead of raising the window. The extension exports `pet.repo.Petlauncher.Extension.ActivateApp(s desktop_id) -> (b activated)` at `/pet/repo/Petlauncher/Extension` on `org.gnome.Shell`, and `GnomeDesktop::activate_desktop_entry` calls it before falling back to GIO. Reason: only GNOME Shell has `Shell.AppSystem` and `Main.activateWindow` to focus an existing window on Wayland and a compositor-owned launch context for applications with no open window, and a synchronous boolean reply lets the program fall back at once when the extension is absent, disabled, or does not know the entry.

## Decision

- The extension looks up `desktop_id` with `Shell.AppSystem.get_default().lookup_app(desktop_id)`.
- When the application has open windows, the extension focuses `windows[0]` with `Main.activateWindow()` and returns `true`.
- When the application has no open windows, the extension launches it with `app.launch(0, -1, Shell.AppLaunchGpu.APP_PREF)` and returns `true` on success.
- When `lookup_app` returns `null`, or `app.launch` fails, `ActivateApp` returns `false` so the program falls back to `gio_unix::DesktopAppInfo::launch` and reports any launch error.

## Considered Options

- Using a GAction state on the program (ADR 0005 / ADR 0009): `org.gtk.Actions` is one-way, so the program would not know synchronously whether the extension is enabled and handled the entry or whether it must fall back to GIO.
- Always launching via GIO from the program: cannot focus existing windows on Wayland (opens a second Firefox window) and relies on the launcher window's activation token right before the launcher hides.

## Consequences

- Without the extension, the program still launches applications via GIO as before, without focusing existing windows.
- `disable()` unexports `/pet/repo/Petlauncher/Extension`, so calls fall back to GIO while the extension is disabled.
