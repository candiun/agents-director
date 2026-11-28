use rusqlite::{Connection, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use tempfile::NamedTempFile;
use thiserror::Error;

const STARTER: &str = include_str!("../../templates/project-instructions.md");

#[derive(Debug, Error)]
pub enum Error {
    #[error("Library database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Library file error: {0}")]
    File(#[from] io::Error),
    #[error("Choose a name for the template.")]
    EmptyName,
    #[error("This template changed on disk. Reload it or create a new template from your draft.")]
    Conflict,
    #[error("This library was created by a newer version of Agents Director.")]
    Version,
}

#[derive(Serialize)]
pub struct Entry {
    pub id: i64,
    pub name: String,
    pub kind: Kind,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Template,
    Snippet,
    Blueprint,
}

impl Kind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Template => "template",
            Self::Snippet => "snippet",
            Self::Blueprint => "blueprint",
        }
    }

    fn folder(self) -> &'static str {
        match self {
            Self::Template => "templates",
            Self::Snippet => "snippets",
            Self::Blueprint => "blueprints",
        }
    }
}

#[derive(Serialize)]
pub struct Document {
    pub entry: Entry,
    pub path: PathBuf,
    pub content: String,
    pub source: Option<SourceMetadata>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct SourceMetadata {
    pub title: String,
    pub url: Option<String>,
    pub path: Option<String>,
    pub revision: Option<String>,
    pub heading: Option<String>,
    pub start: Option<usize>,
    pub end: Option<usize>,
    pub extracted_at: String,
}

pub struct Library {
    db: Connection,
    folder: PathBuf,
}

impl Library {
    pub fn open(root: &Path) -> Result<Self, Error> {
        let folder = root.join("library");
        for kind in [Kind::Template, Kind::Snippet, Kind::Blueprint] {
            fs::create_dir_all(folder.join(kind.folder()))?;
        }

        let mut db = Connection::open(root.join("library.sqlite3"))?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        match tx.query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0))? {
            0 => {
                tx.execute_batch(include_str!("../migrations/001_templates.sql"))?;
                tx.execute(
                    "INSERT INTO templates (name, pending_markdown) VALUES (?1, ?2)",
                    params!["Project instructions", STARTER],
                )?;
            }
            1..=3 => {}
            _ => return Err(Error::Version),
        }

        if tx.query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0))? == 1 {
            tx.execute_batch(include_str!("../migrations/002_library_items.sql"))?;
        }
        if tx.query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0))? == 2 {
            tx.execute_batch(include_str!("../migrations/003_source_metadata.sql"))?;
        }

        tx.commit()?;

        let mut library = Self { db, folder };
        library.finish_creations()?;
        library.finish_deletions()?;

        Ok(library)
    }

    // The committed row journals a new file until its Markdown reaches disk.
    // Retrying after a crash preserves a copy already published or edited externally.
    fn finish_creations(&mut self) -> Result<(), Error> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        {
            let mut statement = tx.prepare(
                "SELECT id, pending_markdown, kind FROM templates WHERE pending_markdown IS NOT NULL AND pending_deletion = 0",
            )?;
            let entries = statement.query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    kind_from_row(row, 2)?,
                ))
            })?;

            for entry in entries {
                let (id, content, kind) = entry?;
                let directory = self.folder.join(kind.folder());
                let path = directory.join(format!("{id}.md"));
                let staged = stage(&directory, &content)?;
                if let Err(err) = staged.persist_noclobber(path)
                    && err.error.kind() != io::ErrorKind::AlreadyExists
                {
                    return Err(err.error.into());
                }
            }
        }

        tx.execute(
            "UPDATE templates SET pending_markdown = NULL WHERE pending_markdown IS NOT NULL",
            [],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn entries(&self) -> Result<Vec<Entry>, Error> {
        let mut statement = self.db.prepare(
            "SELECT id, name, kind FROM templates WHERE pending_deletion = 0 ORDER BY id",
        )?;
        let rows = statement.query_map([], entry_from_row)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    pub fn create(&mut self, name: &str, content: &str, kind: Kind) -> Result<Document, Error> {
        self.create_with_source(name, content, kind, None)
    }

    pub fn create_with_source(
        &mut self,
        name: &str,
        content: &str,
        kind: Kind,
        source: Option<SourceMetadata>,
    ) -> Result<Document, Error> {
        let name = name.trim();
        if name.is_empty() {
            return Err(Error::EmptyName);
        }

        self.db.execute(
            "INSERT INTO templates (name, pending_markdown, kind, source_metadata) VALUES (?1, ?2, ?3, ?4)",
            params![name, content, kind.as_str(), source.map(|value| serde_json::to_string(&value)).transpose().map_err(io::Error::other)?],
        )?;

        let id = self.db.last_insert_rowid();
        self.finish_creations()?;
        self.read(id)
    }

    pub fn rename(&mut self, id: i64, name: &str) -> Result<Entry, Error> {
        let name = name.trim();
        if name.is_empty() {
            return Err(Error::EmptyName);
        }

        let changed = self.db.execute(
            "UPDATE templates SET name = ?1 WHERE id = ?2 AND pending_deletion = 0",
            params![name, id],
        )?;

        if changed == 0 {
            return Err(rusqlite::Error::QueryReturnedNoRows.into());
        }

        Ok(self.db.query_row(
            "SELECT id, name, kind FROM templates WHERE id = ?1",
            [id],
            entry_from_row,
        )?)
    }

    pub fn read(&self, id: i64) -> Result<Document, Error> {
        let entry = self.db.query_row(
            "SELECT id, name, kind FROM templates WHERE id = ?1 AND pending_deletion = 0",
            [id],
            entry_from_row,
        )?;
        let path = self
            .folder
            .join(entry.kind.folder())
            .join(format!("{id}.md"));
        let content = read_template_file(&path)?;
        let metadata: Option<String> = self.db.query_row(
            "SELECT source_metadata FROM templates WHERE id = ?1",
            [id],
            |row| row.get(0),
        )?;
        let source = metadata
            .map(|value| serde_json::from_str(&value))
            .transpose()
            .map_err(io::Error::other)?;
        Ok(Document {
            entry,
            path,
            content,
            source,
        })
    }

    pub fn save(&mut self, id: i64, base: &str, content: &str) -> Result<(), Error> {
        let _guard = crate::live_file::save_lock()?;
        // Serialize compare-and-replace across application instances.
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let kind = tx.query_row(
            "SELECT kind FROM templates WHERE id = ?1 AND pending_deletion = 0",
            [id],
            |row| kind_from_row(row, 0),
        )?;
        let directory = self.folder.join(kind.folder());
        let path = directory.join(format!("{id}.md"));
        let metadata = fs::symlink_metadata(&path)?;
        if !metadata.is_file() || metadata.permissions().readonly() {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "template is read-only or is not a regular file",
            )
            .into());
        }
        let staged = stage(&directory, content)?;
        staged.as_file().set_permissions(metadata.permissions())?;
        if read_template_file(&path)? != base
            || !crate::live_file::same_file(&metadata, &fs::symlink_metadata(&path)?)
        {
            return Err(Error::Conflict);
        }
        // shortcut: external writers can race this check; upgrade if an atomic conditional replacement becomes available.
        staged.persist(&path).map_err(|err| err.error)?;
        tx.commit()?;
        Ok(())
    }

    pub fn delete(&mut self, id: i64) -> Result<(), Error> {
        let changed = self.db.execute(
            "UPDATE templates SET pending_deletion = 1 WHERE id = ?1 AND pending_deletion = 0",
            [id],
        )?;
        if changed == 0 {
            return Err(rusqlite::Error::QueryReturnedNoRows.into());
        }
        self.finish_deletions()
    }

    fn finish_deletions(&mut self) -> Result<(), Error> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        {
            let mut statement =
                tx.prepare("SELECT id, kind FROM templates WHERE pending_deletion = 1")?;
            let entries = statement.query_map([], |row| {
                Ok((row.get::<_, i64>(0)?, kind_from_row(row, 1)?))
            })?;
            for entry in entries {
                let (id, kind) = entry?;
                let path = self.folder.join(kind.folder()).join(format!("{id}.md"));
                if let Err(error) = fs::remove_file(path)
                    && error.kind() != io::ErrorKind::NotFound
                {
                    return Err(error.into());
                }
            }
        }
        tx.execute("UPDATE templates SET pending_deletion = 2, pending_markdown = NULL WHERE pending_deletion = 1", [])?;
        tx.commit()?;
        Ok(())
    }
}

fn read_template_file(path: &Path) -> io::Result<String> {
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
        const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
        options.custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
    }
    let mut file = options.open(path)?;
    let metadata = file.metadata()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;
        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "template is a reparse point",
            ));
        }
    }
    if !metadata.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "template is not a regular file",
        ));
    }
    let mut content = String::new();
    file.read_to_string(&mut content)?;
    Ok(content)
}

fn entry_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Entry> {
    Ok(Entry {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: kind_from_row(row, 2)?,
    })
}

fn kind_from_row(row: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<Kind> {
    let value: String = row.get(index)?;
    match value.as_str() {
        "template" => Ok(Kind::Template),
        "snippet" => Ok(Kind::Snippet),
        "blueprint" => Ok(Kind::Blueprint),
        _ => Err(rusqlite::Error::InvalidColumnType(
            index,
            value,
            rusqlite::types::Type::Text,
        )),
    }
}

fn stage(folder: &Path, content: &str) -> io::Result<NamedTempFile> {
    let mut file = NamedTempFile::new_in(folder)?;
    file.write_all(content.as_bytes())?;
    file.as_file().sync_all()?;
    Ok(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reopen_keeps_edits_and_copies_independent() -> Result<(), Error> {
        let root = tempfile::tempdir()?;
        let mut library = Library::open(root.path())?;
        let starter = library.read(library.entries()?[0].id)?;
        let copy = library.create("Fork", &starter.content, Kind::Template)?;
        library.save(starter.entry.id, &starter.content, "# Edited\n")?;
        drop(library);
        let library = Library::open(root.path())?;
        assert_eq!(library.entries()?.len(), 2);
        assert_eq!(library.read(copy.entry.id)?.content, STARTER);
        assert_eq!(library.read(starter.entry.id)?.content, "# Edited\n");
        Ok(())
    }

    #[test]
    fn stale_edits_preserve_external_content() -> Result<(), Error> {
        let root = tempfile::tempdir()?;
        let mut library = Library::open(root.path())?;
        let doc = library.read(library.entries()?[0].id)?;
        fs::write(&doc.path, "external")?;
        assert!(matches!(
            library.save(doc.entry.id, &doc.content, "draft"),
            Err(Error::Conflict)
        ));
        assert_eq!(fs::read_to_string(doc.path)?, "external");
        Ok(())
    }

    #[test]
    fn interrupted_creation_completes_on_reopen() -> Result<(), Error> {
        let root = tempfile::tempdir()?;
        let library = Library::open(root.path())?;
        library.db.execute(
            "INSERT INTO templates (name, pending_markdown) VALUES ('Pending', 'recover me')",
            [],
        )?;
        let id = library.db.last_insert_rowid();
        drop(library);
        let library = Library::open(root.path())?;
        assert_eq!(library.read(id)?.content, "recover me");
        Ok(())
    }

    #[cfg(unix)]
    #[test]
    fn linked_template_is_rejected() -> Result<(), Error> {
        let root = tempfile::tempdir()?;
        let library = Library::open(root.path())?;
        let doc = library.read(library.entries()?[0].id)?;
        let outside = root.path().join("outside.md");
        fs::write(&outside, "private")?;
        fs::remove_file(&doc.path)?;
        std::os::unix::fs::symlink(&outside, &doc.path)?;
        assert!(library.read(doc.entry.id).is_err());
        Ok(())
    }
}
