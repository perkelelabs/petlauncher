//! R4, first installation: petlauncher writes its global key one time.
//!
//! When GNOME has no custom shortcut of petlauncher, the program writes it
//! with the key of the setting `hotkey` and the command `<current_exe> toggle`
//! (falling back to `petlauncher toggle`), but only when no other GNOME key
//! binding has that key. The program never changes a different key binding.
//! With a conflict it writes nothing and shows a notice in the launcher
//! window, with a button that opens the Global Key page of the settings
//! window. It tries again at the next show and the next start.
//!
//! A marker file in the state directory records that the first installation
//! is done. While it exists, the program does not write the key again, so a
//! key that the owner removed in GNOME Settings stays removed.

use std::fs;
use std::io;
use std::path::Path;

use petlauncher_gnome::{Conflict, CustomShortcuts, TOGGLE_COMMAND};

/// The marker file in the state directory. Delete it to do the first
/// installation again at the next start.
pub const MARKER: &str = "global-key-installed";

/// The command for the GNOME custom shortcut (R4): the path of this executable
/// with `toggle`, or `TOGGLE_COMMAND` when the path cannot be used.
///
/// Using the absolute executable path makes the shortcut work when
/// `gsd-media-keys` runs without `~/.local/bin` in `PATH`.
pub fn toggle_command() -> String {
    let exe = std::env::current_exe().ok();
    toggle_command_for(exe.as_deref())
}

fn toggle_command_for(program: Option<&Path>) -> String {
    program
        .and_then(Path::to_str)
        .and_then(shell_argument)
        .map(|arg| format!("{arg} toggle"))
        .unwrap_or_else(|| TOGGLE_COMMAND.to_owned())
}

/// Quotes one argument for GLib's `g_shell_parse_argv`, leaving simple paths
/// unquoted. Returns `None` for empty strings or strings with line breaks.
fn shell_argument(text: &str) -> Option<String> {
    if text.is_empty() || text.contains(['\n', '\r']) {
        return None;
    }
    let simple = text
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'/' | b'.' | b'_' | b'+' | b'-'));
    if simple {
        return Some(text.to_owned());
    }
    Some(format!("'{}'", text.replace('\'', "'\\''")))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FirstInstall {
    /// The marker file exists. Nothing changed.
    Done,
    /// GNOME has a key for petlauncher already. Nothing changed.
    KeyExists(String),
    /// The setting `hotkey` is empty. Nothing changed.
    NoKey,
    /// petlauncher has the key now.
    Installed(String),
    /// Other key bindings have the key. Nothing changed, and the marker is
    /// not written, so the program tries again.
    Conflicts {
        key: String,
        conflicts: Vec<Conflict>,
    },
}

impl FirstInstall {
    /// The line for the log.
    pub fn log_line(&self) -> String {
        match self {
            Self::Done => "the first installation of the global key is done already".into(),
            Self::KeyExists(key) => format!("GNOME has the global key {key} for petlauncher"),
            Self::NoKey => "the setting hotkey is empty, so no global key is set".into(),
            Self::Installed(key) => {
                format!("the global key {key} runs \"{}\"", toggle_command())
            }
            Self::Conflicts { key, conflicts } => {
                let names: Vec<String> = conflicts.iter().map(ToString::to_string).collect();
                format!(
                    "the global key {key} is not set, because it is the key of {}",
                    names.join(" and of ")
                )
            }
        }
    }

    /// The notice for the launcher window, for a conflict only: one line
    /// for each key binding with the key. `label` gives the key as GNOME
    /// Settings shows it, for example `key_label`.
    pub fn notice(&self, label: impl Fn(&str) -> String) -> Option<String> {
        let Self::Conflicts { key, conflicts } = self else {
            return None;
        };
        let mut text = format!(
            "petlauncher has no global key, because these key bindings of GNOME have {}:",
            label(key)
        );
        for conflict in conflicts {
            match &conflict.section {
                Some(section) => text.push_str(&format!("\n• {section}: {}", conflict.name)),
                None => text.push_str(&format!("\n• {}, {}", conflict.name, conflict.place())),
            }
        }
        Some(text)
    }
}

/// The key as GNOME Settings shows it, for example "Super+Space" for
/// `<Super>space`.
pub fn key_label(accelerator: &str) -> String {
    gtk::accelerator_parse(accelerator)
        .map(|(key, modifiers)| gtk::accelerator_get_label(key, modifiers).to_string())
        .filter(|label| !label.is_empty())
        .unwrap_or_else(|| accelerator.to_owned())
}

/// Does the first installation when the marker file in `state_dir` does
/// not exist. The error is for the log: a GSettings write or the marker
/// file failed, and the next show tries again.
pub fn install_once(
    shortcuts: &CustomShortcuts,
    hotkey: &str,
    state_dir: &Path,
) -> Result<FirstInstall, String> {
    let marker = state_dir.join(MARKER);
    if marker.exists() {
        return Ok(FirstInstall::Done);
    }
    let result = match shortcuts.global_key() {
        Some(key) => FirstInstall::KeyExists(key),
        None if hotkey.trim().is_empty() => FirstInstall::NoKey,
        None => {
            let command = toggle_command();
            let conflicts = shortcuts
                .set_global_key_if_free(hotkey, &command)
                .map_err(|error| error.to_string())?;
            if !conflicts.is_empty() {
                return Ok(FirstInstall::Conflicts {
                    key: hotkey.to_owned(),
                    conflicts,
                });
            }
            FirstInstall::Installed(hotkey.to_owned())
        }
    };
    write_marker(&marker, &result.log_line())?;
    Ok(result)
}

/// The owner set the global key in the settings window, or removed it
/// (`None`). The first installation is then done: the program does not
/// write the key of the setting `hotkey` again.
pub fn record_owner_choice(state_dir: &Path, key: Option<&str>) -> Result<(), String> {
    let line = match key {
        Some(key) => format!("the owner set the global key {key} in the settings window"),
        None => "the owner removed the global key in the settings window".to_owned(),
    };
    write_marker(&state_dir.join(MARKER), &line)
}

fn write_marker(marker: &Path, line: &str) -> Result<(), String> {
    let write = || -> io::Result<()> {
        if let Some(dir) = marker.parent() {
            fs::create_dir_all(dir)?;
        }
        fs::write(
            marker,
            format!(
                "The first installation of the global key of petlauncher is done (R4): {line}.\n\
                 petlauncher does not write the key again while this file exists.\n"
            ),
        )
    };
    write().map_err(|error| format!("{}: {error}", marker.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use gtk::gio::prelude::*;

    use crate::test_support::{SettingsBackendFixture, ENTRY, NOTES, WM};

    /// A custom shortcut of a different program with Super+Space, and the
    /// input source switch with no key.
    struct Fixture(SettingsBackendFixture);

    impl Fixture {
        fn new() -> Self {
            Self(SettingsBackendFixture::with_one_conflict())
        }

        fn settings(&self, schema: &str, path: Option<&str>) -> gtk::gio::Settings {
            self.0.settings(schema, path)
        }

        fn shortcuts(&self) -> CustomShortcuts {
            self.0.shortcuts()
        }

        fn install(&self, hotkey: &str) -> Result<FirstInstall, String> {
            install_once(&self.shortcuts(), hotkey, self.0.state_dir())
        }

        fn marker(&self) -> bool {
            self.0.state_dir().join(MARKER).exists()
        }
    }

    #[test]
    fn a_conflict_writes_nothing_and_no_marker() {
        let fixture = Fixture::new();

        let result = fixture.install("<Super>space").unwrap();

        let FirstInstall::Conflicts { key, conflicts } = &result else {
            panic!("{result:?}");
        };
        assert_eq!(key, "<Super>space");
        assert_eq!(conflicts.len(), 1);
        assert_eq!(conflicts[0].name, "Show Scratch Notes");
        assert_eq!(fixture.shortcuts().global_key(), None);
        assert_eq!(
            fixture.settings(ENTRY, Some(NOTES)).string("binding"),
            "<Super>space"
        );
        assert!(!fixture.marker());
    }

    #[test]
    fn a_choice_of_the_owner_ends_the_first_installation() {
        let fixture = Fixture::new();

        record_owner_choice(fixture.0.state_dir(), Some("<Control><Super>k")).unwrap();
        let result = fixture.install("<Super>space").unwrap();

        assert_eq!(result, FirstInstall::Done);
        let text = fs::read_to_string(fixture.0.state_dir().join(MARKER)).unwrap();
        assert!(
            text.contains("the owner set the global key <Control><Super>k"),
            "{text}"
        );
        assert_eq!(fixture.shortcuts().global_key(), None);
    }

    #[test]
    fn a_removed_key_stays_removed_after_the_next_start() {
        let fixture = Fixture::new();

        record_owner_choice(fixture.0.state_dir(), None).unwrap();

        assert_eq!(fixture.install("<Super>space").unwrap(), FirstInstall::Done);
        assert!(fixture.marker());
    }

    #[test]
    fn the_notice_names_the_key_and_each_binding_with_it() {
        let fixture = Fixture::new();

        let notice = fixture
            .install("<Super>space")
            .unwrap()
            .notice(|key| format!("label of {key}"))
            .unwrap();

        assert_eq!(
            notice,
            "petlauncher has no global key, because these key bindings of GNOME have \
             label of <Super>space:\n• Custom Shortcuts: Show Scratch Notes"
        );
    }

    #[test]
    fn the_key_is_written_when_no_binding_has_it() {
        let fixture = Fixture::new();
        fixture
            .settings(ENTRY, Some(NOTES))
            .set_string("binding", "")
            .unwrap();

        let result = fixture.install("<Super>space").unwrap();

        assert_eq!(result, FirstInstall::Installed("<Super>space".into()));
        assert_eq!(result.notice(str::to_owned), None);
        assert_eq!(
            fixture.shortcuts().global_key().as_deref(),
            Some("<Super>space")
        );
        assert_eq!(
            fixture
                .settings(ENTRY, Some(petlauncher_gnome::SHORTCUT_PATH))
                .string("command"),
            toggle_command()
        );
        assert!(fixture.marker());
    }

    #[test]
    fn the_gnome_default_input_source_key_is_a_conflict() {
        let fixture = Fixture::new();
        fixture.settings(WM, None).reset("switch-input-source");
        fixture
            .settings(ENTRY, Some(NOTES))
            .set_string("binding", "")
            .unwrap();

        let notice = fixture
            .install("<Super>space")
            .unwrap()
            .notice(str::to_owned)
            .unwrap();

        assert!(
            notice.contains("\n• Typing: Switch to next input source"),
            "{notice}"
        );
    }

    #[test]
    fn a_key_that_the_owner_removed_later_is_not_written_again() {
        let fixture = Fixture::new();
        fixture.install("<Super>F12").unwrap();
        fixture
            .shortcuts()
            .set_global_key("", TOGGLE_COMMAND)
            .unwrap();

        let second = fixture.install("<Super>F12").unwrap();

        assert_eq!(second, FirstInstall::Done);
        assert_eq!(fixture.shortcuts().global_key(), None);
    }

    #[test]
    fn an_existing_key_of_petlauncher_stays_and_the_marker_is_written() {
        let fixture = Fixture::new();
        fixture
            .shortcuts()
            .set_global_key("<Super>F12", TOGGLE_COMMAND)
            .unwrap();

        let result = fixture.install("<Super>space").unwrap();

        assert_eq!(result, FirstInstall::KeyExists("<Super>F12".into()));
        assert!(fixture.marker());
    }

    #[test]
    fn an_empty_hotkey_sets_no_key_and_writes_the_marker() {
        let fixture = Fixture::new();

        let result = fixture.install(" ").unwrap();

        assert_eq!(result, FirstInstall::NoKey);
        assert_eq!(fixture.shortcuts().global_key(), None);
        assert!(fixture.marker());
    }

    #[test]
    fn a_wrong_hotkey_is_an_error_and_writes_nothing() {
        let fixture = Fixture::new();

        let error = fixture.install("<Win>space").unwrap_err();

        assert!(error.contains("<Win>"), "{error}");
        assert_eq!(fixture.shortcuts().global_key(), None);
        assert!(!fixture.marker());
    }

    #[test]
    fn the_log_lines_tell_what_happened() {
        let conflict = FirstInstall::Conflicts {
            key: "<Super>space".into(),
            conflicts: Vec::new(),
        };

        assert!(FirstInstall::Done.log_line().contains("done already"));
        assert!(FirstInstall::NoKey.log_line().contains("empty"));
        assert!(FirstInstall::KeyExists("<Alt>F1".into())
            .log_line()
            .contains("<Alt>F1"));
        assert!(FirstInstall::Installed("<Alt>F1".into())
            .log_line()
            .contains(&toggle_command()));
        assert!(conflict.log_line().contains("is not set"));
    }

    #[test]
    fn toggle_command_uses_the_executable_path_and_quotes_special_characters() {
        assert_eq!(
            toggle_command_for(Some(Path::new("/home/u/.local/bin/petlauncher"))),
            "/home/u/.local/bin/petlauncher toggle"
        );
        assert_eq!(
            toggle_command_for(Some(Path::new("/home/my user/.local/bin/petlauncher"))),
            "'/home/my user/.local/bin/petlauncher' toggle"
        );
        assert_eq!(
            toggle_command_for(Some(Path::new("/home/o'neil/bin/petlauncher"))),
            "'/home/o'\\''neil/bin/petlauncher' toggle"
        );
        assert_eq!(
            toggle_command_for(Some(Path::new("/tmp/bad\npath"))),
            TOGGLE_COMMAND
        );
        assert_eq!(toggle_command_for(None), TOGGLE_COMMAND);
        assert!(toggle_command().ends_with(" toggle"));
    }
}
