//! Calls to the petlauncher GNOME Shell extension over D-Bus (ADR 0011).

use std::path::Path;

use gio::prelude::*;

const NAME: &str = "org.gnome.Shell";
const PATH: &str = "/pet/repo/Petlauncher/Extension";
const INTERFACE: &str = "pet.repo.Petlauncher.Extension";
const TIMEOUT_MS: i32 = 2_000;

/// Asks the GNOME Shell extension to focus an existing window of the
/// desktop entry at `path` or launch it through GNOME Shell. Returns
/// `false` when the extension is absent, does not know the entry, or the
/// call fails, so the caller can fall back to GIO.
pub(crate) fn activate_app(bus: &gio::DBusConnection, path: &Path) -> bool {
    let Some(id) = desktop_id(path) else {
        return false;
    };
    let Ok(reply) = bus.call_sync(
        Some(NAME),
        PATH,
        INTERFACE,
        "ActivateApp",
        Some(&(id.as_str(),).to_variant()),
        Some(glib::VariantTy::new("(b)").expect("a valid signature")),
        gio::DBusCallFlags::NONE,
        TIMEOUT_MS,
        gio::Cancellable::NONE,
    ) else {
        return false;
    };
    reply.child_value(0).get::<bool>().unwrap_or(false)
}

fn desktop_id(path: &Path) -> Option<String> {
    let entry = gio_unix::DesktopAppInfo::from_filename(path)?;
    entry.id().map(String::from)
}
