use std::fs;
use std::io::{self, Read, Write};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use tempfile::NamedTempFile;

static SAVE_LOCK: Mutex<()> = Mutex::new(());

pub(crate) fn save_lock() -> io::Result<MutexGuard<'static, ()>> {
    SAVE_LOCK
        .lock()
        .map_err(|_| io::Error::other("File save lock is unavailable"))
}

fn open_regular(path: &Path) -> io::Result<fs::File> {
    let mut options = fs::OpenOptions::new();
    options.read(true);

    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }

    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(0x0020_0000);
    }

    let file = options.open(path)?;
    let metadata = file.metadata()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if metadata.file_attributes() & 0x0000_0400 != 0 {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "File is a reparse point",
            ));
        }
    }

    if !metadata.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "File is not a regular file",
        ));
    }

    Ok(file)
}

pub(crate) fn same_file(original: &fs::Metadata, current: &fs::Metadata) -> bool {
    if !current.is_file() {
        return false;
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        original.dev() == current.dev()
            && original.ino() == current.ino()
            && original.len() == current.len()
            && original.mtime() == current.mtime()
            && original.mtime_nsec() == current.mtime_nsec()
            && original.ctime() == current.ctime()
            && original.ctime_nsec() == current.ctime_nsec()
    }

    #[cfg(not(unix))]
    {
        original.len() == current.len() && original.modified().ok() == current.modified().ok()
    }
}

pub fn read(path: &Path) -> io::Result<String> {
    if !path.is_absolute() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Choose an absolute file path",
        ));
    }
    fs::read_to_string(path)
}

pub fn save(path: &Path, base: &str, content: &str) -> io::Result<()> {
    let _guard = save_lock()?;

    if !path.is_absolute() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Choose an absolute file path",
        ));
    }

    let mut original = open_regular(path)?;
    let metadata = original.metadata()?;
    if !metadata.is_file() || metadata.permissions().readonly() {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "File is read-only or is not a regular file",
        ));
    }

    let parent = path.parent().ok_or_else(|| {
        io::Error::new(io::ErrorKind::InvalidInput, "File has no parent directory")
    })?;
    let mut staged = NamedTempFile::new_in(parent)?;
    staged.write_all(content.as_bytes())?;
    staged.as_file().set_permissions(metadata.permissions())?;
    staged.as_file().sync_all()?;

    let mut current = String::new();
    original.read_to_string(&mut current)?;
    if current != base || !same_file(&metadata, &fs::symlink_metadata(path)?) {
        return Err(io::Error::other(
            "File changed on disk. Review the conflict before saving.",
        ));
    }

    // shortcut: external writers can race this check; upgrade if an atomic conditional replacement becomes available.
    staged.persist(path).map_err(|error| error.error)?;
    Ok(())
}

pub fn save_copy(path: &Path, content: &str) -> io::Result<()> {
    let _guard = save_lock()?;

    if !path.is_absolute() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Choose an absolute file path",
        ));
    }

    let parent = path.parent().ok_or_else(|| {
        io::Error::new(io::ErrorKind::InvalidInput, "File has no parent directory")
    })?;
    let mut staged = NamedTempFile::new_in(parent)?;
    staged.write_all(content.as_bytes())?;
    staged.as_file().sync_all()?;

    staged
        .persist_noclobber(path)
        .map_err(|error| error.error)?;
    Ok(())
}
