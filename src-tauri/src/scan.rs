use std::{
    fs, io,
    path::{Path, PathBuf},
};

const IGNORED_DIRECTORIES: &[&str] = &[
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    ".npm",
    ".pnpm-store",
    ".yarn",
    "target",
    "build",
    "dist",
    ".build",
    "DerivedData",
    ".swiftpm",
    ".cache",
    ".next",
    ".nuxt",
    "coverage",
    "vendor",
    "__pycache__",
    ".venv",
    "venv",
];

pub fn scan(root: &Path) -> io::Result<Vec<PathBuf>> {
    if !root.is_absolute() || !root.is_dir() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Choose an existing directory",
        ));
    }
    let mut pending = vec![root.to_path_buf()];
    let mut found = Vec::new();
    while let Some(directory) = pending.pop() {
        for entry in fs::read_dir(directory)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            let name = entry.file_name();
            if kind.is_dir() && !IGNORED_DIRECTORIES.iter().any(|ignored| name == *ignored) {
                pending.push(entry.path());
            } else if kind.is_file() && (name == "AGENTS.md" || name == "CLAUDE.md") {
                found.push(entry.path());
            }
        }
    }
    found.sort();
    Ok(found)
}
