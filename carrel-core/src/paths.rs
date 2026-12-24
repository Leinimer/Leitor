//! Shared path utilities used by both the desktop app and future headless
//! binaries. Kept deliberately small — only defaults that have no dependency
//! on a running Tauri app.

use std::path::{Path, PathBuf};

use crate::error::{CarrelError, CarrelResult};

const LEGACY_LIBRARY_DIR_NAME: &str = "Carrel Library";
const LIBRARY_DIR_NAME: &str = "Leitor Library";

/// Returns `true` when `dir` exists and already contains at least one entry.
fn dir_has_entries(dir: &Path) -> bool {
    std::fs::read_dir(dir)
        .map(|mut entries| entries.next().is_some())
        .unwrap_or(false)
}

/// Pure resolver for the default library folder under a user's `Documents`
/// directory.
///
/// Strategy for safe compatibility across the Carrel → Leitor rebrand:
/// - Existing installations that have `Documents/Carrel Library` on disk keep
///   using it automatically unless `Documents/Leitor Library` already exists
///   with migrated/populated content.
/// - Fresh installations (no legacy `Carrel Library` directory) use
///   `Documents/Leitor Library`.
/// - Files are never moved or deleted automatically, and a second empty
///   library folder is never created alongside an existing legacy one.
pub fn resolve_default_library_folder(documents_dir: &Path) -> PathBuf {
    let legacy = documents_dir.join(LEGACY_LIBRARY_DIR_NAME);
    let current = documents_dir.join(LIBRARY_DIR_NAME);

    if legacy.exists() && !dir_has_entries(&current) {
        legacy
    } else {
        current
    }
}

/// Default library folder for book storage. Resolves to
/// `~/Documents/Leitor Library` on fresh installations, while automatically
/// preserving `~/Documents/Carrel Library` when an existing legacy library is
/// present on disk.
///
/// Returns a `CarrelError::Internal` when the user's home directory cannot be
/// resolved (very rare — typically means `$HOME` is unset and no platform
/// fallback worked).
pub fn default_library_folder() -> CarrelResult<String> {
    let home = dirs::home_dir()
        .ok_or_else(|| CarrelError::internal("Could not determine home directory"))?;
    let documents_dir = home.join("Documents");
    Ok(resolve_default_library_folder(&documents_dir)
        .to_string_lossy()
        .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_library_folder_ends_with_expected_library_dir() {
        // This relies on `dirs::home_dir()` returning something. On CI runners
        // and dev machines this is always set; if not, the test simply exits
        // successfully via the early-return inside the helper.
        if let Ok(path) = default_library_folder() {
            assert!(
                path.ends_with("Documents/Leitor Library")
                    || path.ends_with("Documents\\Leitor Library")
                    || path.ends_with("Documents/Carrel Library")
                    || path.ends_with("Documents\\Carrel Library"),
                "unexpected path shape: {path}"
            );
        }
    }

    #[test]
    fn fresh_install_uses_leitor_library() {
        let tmp = tempfile::tempdir().unwrap();
        let resolved = resolve_default_library_folder(tmp.path());
        assert_eq!(resolved, tmp.path().join("Leitor Library"));
    }

    #[test]
    fn existing_legacy_carrel_library_is_prioritized() {
        let tmp = tempfile::tempdir().unwrap();
        let legacy = tmp.path().join("Carrel Library");
        std::fs::create_dir_all(&legacy).unwrap();
        let resolved = resolve_default_library_folder(tmp.path());
        assert_eq!(resolved, legacy);
    }

    #[test]
    fn existing_legacy_library_wins_over_empty_leitor_dir() {
        let tmp = tempfile::tempdir().unwrap();
        let legacy = tmp.path().join("Carrel Library");
        let current = tmp.path().join("Leitor Library");
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::create_dir_all(&current).unwrap();
        let resolved = resolve_default_library_folder(tmp.path());
        assert_eq!(resolved, legacy);
    }

    #[test]
    fn populated_leitor_library_takes_precedence_after_migration() {
        let tmp = tempfile::tempdir().unwrap();
        let legacy = tmp.path().join("Carrel Library");
        let current = tmp.path().join("Leitor Library");
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::create_dir_all(&current).unwrap();
        std::fs::write(current.join("book-1.epub"), b"dummy").unwrap();
        let resolved = resolve_default_library_folder(tmp.path());
        assert_eq!(resolved, current);
    }
}
