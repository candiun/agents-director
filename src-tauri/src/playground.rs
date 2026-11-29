use ignore::{DirEntry, WalkBuilder};
use serde::Serialize;
use std::{
    fs,
    io::Read,
    path::{Component, Path, PathBuf},
};

#[derive(Serialize)]
pub(crate) struct Snapshot {
    pub path: PathBuf,
    pub relative_path: PathBuf,
    pub content: String,
    pub root: Option<PathBuf>,
}

#[derive(Serialize)]
pub(crate) struct Import {
    pub files: Vec<Snapshot>,
    pub skipped_binary: usize,
}

fn allowed(entry: &DirEntry) -> bool {
    if entry.depth() == 0 {
        return true;
    }
    let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
    if entry.file_type().is_some_and(|kind| kind.is_symlink()) {
        return false;
    }
    if entry.file_type().is_some_and(|kind| kind.is_dir()) {
        return !matches!(
            name.as_str(),
            ".git"
                | ".hg"
                | ".svn"
                | "node_modules"
                | "target"
                | "dist"
                | "build"
                | ".next"
                | ".venv"
                | "venv"
                | "__pycache__"
                | "vendor"
                | "coverage"
                | ".idea"
                | ".aws"
                | ".ssh"
                | ".kube"
                | ".terraform"
        );
    }
    !(matches!(
        name.as_str(),
        "package-lock.json" | "yarn.lock" | "pnpm-lock.yaml"
    ) || name == ".env"
        || name.starts_with(".env.")
        || name == ".envrc"
        || name == "credentials"
        || name.starts_with("credentials.")
        || name == "secrets"
        || name.starts_with("secrets.")
        || name == "id_rsa"
        || name == "id_ed25519"
        || name == ".npmrc"
        || name == ".netrc"
        || name == ".pypirc"
        || name == "terraform.tfstate"
        || name.starts_with("terraform.tfstate.")
        || name.ends_with(".pem")
        || name.ends_with(".key")
        || name.ends_with(".p12")
        || name.ends_with(".pfx")
        || name.ends_with(".keystore"))
}

fn is_link(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        metadata.file_attributes() & 0x0000_0400 != 0
    }
    #[cfg(not(windows))]
    {
        metadata.file_type().is_symlink()
    }
}

#[cfg(unix)]
fn open_directory(root: &Path) -> Result<fs::File, String> {
    use rustix::fs::{Mode, OFlags, openat};
    let mut directory = fs::File::open("/").map_err(|error| error.to_string())?;
    for component in root.components() {
        match component {
            Component::RootDir => {}
            Component::Normal(name) => {
                let descriptor = openat(
                    &directory,
                    name,
                    OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                    Mode::empty(),
                )
                .map_err(|error| error.to_string())?;
                directory = fs::File::from(descriptor);
            }
            _ => return Err("Invalid source directory.".into()),
        }
    }
    Ok(directory)
}

#[cfg(windows)]
fn open_directory(root: &Path) -> Result<fs::File, String> {
    cap_std::fs::Dir::open_ambient_dir(root, cap_std::ambient_authority())
        .map(cap_std::fs::Dir::into_std_file)
        .map_err(|error| error.to_string())
}

#[cfg(unix)]
fn read_beneath(root: &fs::File, relative: &Path) -> Result<Vec<u8>, String> {
    use rustix::fs::{Mode, OFlags, openat};
    let mut components = relative.components().peekable();
    let mut directory = root.try_clone().map_err(|error| error.to_string())?;
    while let Some(component) = components.next() {
        let Component::Normal(name) = component else {
            return Err("Invalid reference path.".into());
        };
        let is_dir = components.peek().is_some();
        let flags = OFlags::RDONLY
            | OFlags::NOFOLLOW
            | OFlags::CLOEXEC
            | OFlags::NONBLOCK
            | if is_dir {
                OFlags::DIRECTORY
            } else {
                OFlags::empty()
            };
        let descriptor =
            openat(&directory, name, flags, Mode::empty()).map_err(|error| error.to_string())?;
        let mut file = fs::File::from(descriptor);
        if is_dir {
            directory = file;
        } else {
            if !file
                .metadata()
                .map_err(|error| error.to_string())?
                .is_file()
            {
                return Err("Reference is not a regular file.".into());
            }
            let mut content = Vec::new();
            file.read_to_end(&mut content)
                .map_err(|error| error.to_string())?;
            return Ok(content);
        }
    }
    Err("Invalid reference path.".into())
}

#[cfg(windows)]
fn read_beneath(root: &fs::File, relative: &Path) -> Result<Vec<u8>, String> {
    if !relative
        .components()
        .all(|part| matches!(part, Component::Normal(_)))
    {
        return Err("Invalid reference path.".into());
    }
    let directory =
        cap_std::fs::Dir::from_std_file(root.try_clone().map_err(|error| error.to_string())?);
    let mut file = directory
        .open(relative)
        .map_err(|error| error.to_string())?;
    if !file
        .metadata()
        .map_err(|error| error.to_string())?
        .is_file()
    {
        return Err("Reference is not a regular file.".into());
    }
    let mut content = Vec::new();
    file.read_to_end(&mut content)
        .map_err(|error| error.to_string())?;
    Ok(content)
}

pub(crate) fn import_directory(path: &Path) -> Result<Import, String> {
    if !path.is_absolute() {
        return Err("Choose an absolute directory path.".into());
    }
    if is_link(&fs::symlink_metadata(path).map_err(|error| error.to_string())?) {
        return Err("Choose a directory rather than a symbolic link.".into());
    }
    let root = path.canonicalize().map_err(|error| error.to_string())?;
    let directory = open_directory(&root)?;
    if !directory
        .metadata()
        .map_err(|error| error.to_string())?
        .is_dir()
    {
        return Err("Choose a directory.".into());
    }
    let mut builder = WalkBuilder::new(&root);
    builder
        .hidden(false)
        .follow_links(false)
        .require_git(false)
        .filter_entry(allowed);
    let mut files = Vec::new();
    let mut skipped_binary = 0;
    for entry in builder.build() {
        let entry = entry.map_err(|error| format!("Directory import failed: {error}"))?;
        if !entry.file_type().is_some_and(|kind| kind.is_file()) {
            continue;
        }
        let relative = entry
            .path()
            .strip_prefix(&root)
            .map_err(|_| "Invalid reference path.")?;
        let bytes = read_beneath(&directory, relative)
            .map_err(|error| format!("Could not read {}: {error}", relative.display()))?;
        if bytes.contains(&0) {
            skipped_binary += 1;
            continue;
        }
        let Ok(content) = String::from_utf8(bytes) else {
            skipped_binary += 1;
            continue;
        };
        files.push(Snapshot {
            path: root.join(relative),
            relative_path: relative.to_owned(),
            content,
            root: Some(root.clone()),
        });
    }
    files.sort_by(|a, b| a.relative_path.cmp(&b.relative_path));
    Ok(Import {
        files,
        skipped_binary,
    })
}

pub(crate) fn import_paths(paths: Vec<PathBuf>) -> Result<Import, String> {
    let mut output = Import {
        files: Vec::new(),
        skipped_binary: 0,
    };
    for path in paths {
        if !path.is_absolute() {
            return Err("Choose absolute paths.".into());
        }
        let metadata = fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
        if is_link(&metadata) {
            return Err(format!(
                "Symbolic links cannot be imported: {}",
                path.display()
            ));
        }
        if metadata.is_dir() {
            let imported = import_directory(&path)?;
            output.files.extend(imported.files);
            output.skipped_binary += imported.skipped_binary;
        } else if metadata.is_file() {
            let relative_path: PathBuf = path.file_name().ok_or("Invalid file path.")?.into();
            let parent = path
                .parent()
                .ok_or("Invalid file path.")?
                .canonicalize()
                .map_err(|error| error.to_string())?;
            let directory = open_directory(&parent)?;
            let bytes = read_beneath(&directory, &relative_path)?;
            if bytes.contains(&0) {
                output.skipped_binary += 1;
                continue;
            }
            let Ok(content) = String::from_utf8(bytes) else {
                output.skipped_binary += 1;
                continue;
            };
            output.files.push(Snapshot {
                path: parent.join(&relative_path),
                relative_path,
                content,
                root: None,
            });
        } else {
            return Err(format!(
                "Not a regular file or directory: {}",
                path.display()
            ));
        }
    }
    Ok(output)
}

pub(crate) fn refresh_directory_file(root: &Path, relative: &Path) -> Result<String, String> {
    if !root.is_absolute()
        || !relative
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
    {
        return Err("Invalid reference path.".into());
    }
    if is_link(&fs::symlink_metadata(root).map_err(|error| error.to_string())?) {
        return Err("Source directory is a symbolic link.".into());
    }
    let directory = open_directory(root)?;
    let content = read_beneath(&directory, relative)?;
    if content.contains(&0) {
        return Err("Source is a binary file.".into());
    }
    String::from_utf8(content).map_err(|_| "Source is not UTF-8 text.".into())
}

pub(crate) fn refresh_file(path: &Path) -> Result<String, String> {
    if !path.is_absolute() {
        return Err("Choose an absolute file path.".into());
    }
    let parent = path.parent().ok_or("Invalid file path.")?;
    let name = Path::new(path.file_name().ok_or("Invalid file path.")?);
    let directory = open_directory(parent)?;
    let content = read_beneath(&directory, name)?;
    if content.contains(&0) {
        return Err("Source is a binary file.".into());
    }
    String::from_utf8(content).map_err(|_| "Source is not UTF-8 text.".into())
}
