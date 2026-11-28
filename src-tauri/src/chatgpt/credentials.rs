use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

const SERVICE: &str = "dev.agentsdirector.chatgpt";
#[derive(Clone, Serialize, Deserialize)]
pub struct Session {
    pub client_id: String,
    pub subject: String,
    pub email: Option<String>,
    pub access_token: String,
    pub refresh_token: String,
    pub id_token: String,
    pub expires_at: u64,
}

#[derive(Serialize)]
pub struct Account {
    pub email: Option<String>,
    pub model: String,
    pub is_default: bool,
}

fn db(root: &Path) -> Result<Connection, String> {
    std::fs::create_dir_all(root).map_err(|_| "Could not create app data directory.")?;
    let db = Connection::open(root.join("chatgpt.sqlite3"))
        .map_err(|_| "Could not open ChatGPT settings.")?;
    db.execute_batch("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS refresh_lease (id INTEGER PRIMARY KEY CHECK (id=1), owner TEXT NOT NULL, expires INTEGER NOT NULL); INSERT OR IGNORE INTO refresh_lease VALUES (1,'',0);").map_err(|_| "Could not initialize ChatGPT settings.")?;
    Ok(db)
}

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, "active-session")
        .map_err(|_| "System credential storage is unavailable.".into())
}

fn read_setting(db: &Connection, key: &str) -> Result<Option<String>, String> {
    use rusqlite::OptionalExtension;
    db.query_row("SELECT value FROM settings WHERE key=?1", [key], |row| {
        row.get(0)
    })
    .optional()
    .map_err(|_| "Could not read ChatGPT settings.".into())
}

pub fn host(root: &Path) -> Result<String, String> {
    let db = db(root)?;
    db.execute(
        "INSERT OR IGNORE INTO settings (key,value) VALUES ('host',?1)",
        [format!("urn:uuid:{}", uuid::Uuid::new_v4())],
    )
    .map_err(|_| "Could not store host identity.")?;
    read_setting(&db, "host")?.ok_or("Host identity is unavailable.".into())
}

pub fn registration(root: &Path) -> Result<Option<(String, String)>, String> {
    let db = db(root)?;
    Ok(read_setting(&db, "client_id")?.zip(read_setting(&db, "subject")?))
}

pub fn account(root: &Path) -> Result<Option<Account>, String> {
    let db = db(root)?;
    if read_setting(&db, "connected")?.as_deref() != Some("1") {
        return Ok(None);
    }
    Ok(Some(Account {
        email: read_setting(&db, "email")?.filter(|s| !s.is_empty()),
        model: read_setting(&db, "model")?.unwrap_or_default(),
        is_default: read_setting(&db, "default")?.as_deref() == Some("1"),
    }))
}

pub fn load(root: &Path) -> Result<Session, String> {
    if account(root)?.is_none() {
        return Err("Sign in with ChatGPT first.".into());
    }
    let raw = entry()?.get_password().map_err(
        |_| "Could not read the ChatGPT session from system credentials. Sign in again.",
    )?;
    serde_json::from_str(&raw).map_err(|_| "The ChatGPT session is invalid. Sign in again.".into())
}

pub fn save_session(root: &Path, session: &Session) -> Result<(), String> {
    let raw =
        serde_json::to_string(session).map_err(|_| "Could not prepare ChatGPT credentials.")?;
    entry()?
        .set_password(&raw)
        .map_err(|_| "Could not save the ChatGPT session in system credentials.")?;
    let db = db(root)?;
    for (name, value) in [
        ("connected", "1"),
        ("email", session.email.as_deref().unwrap_or("")),
        ("client_id", session.client_id.as_str()),
        ("subject", session.subject.as_str()),
    ] {
        db.execute("INSERT INTO settings VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", params![name, value]).map_err(|_| "Could not save ChatGPT account settings.")?;
    }
    Ok(())
}

pub fn set_preferences(root: &Path, model: &str, is_default: bool) -> Result<(), String> {
    if account(root)?.is_none() {
        return Err("Sign in with ChatGPT first.".into());
    }
    let db = db(root)?;
    for (name, value) in [
        ("model", model),
        ("default", if is_default { "1" } else { "0" }),
    ] {
        db.execute("INSERT INTO settings VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", params![name, value]).map_err(|_| "Could not save ChatGPT settings.")?;
    }
    Ok(())
}

pub fn set_default(root: &Path, is_default: bool) -> Result<(), String> {
    let db = db(root)?;
    db.execute("INSERT INTO settings VALUES ('default',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [if is_default { "1" } else { "0" }]).map_err(|_| "Could not save ChatGPT settings.")?;
    Ok(())
}

pub fn clear(root: &Path) -> Result<(), String> {
    let db = db(root)?;

    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => {}
        Err(_) => {
            return Err("Could not remove the ChatGPT session from system credentials.".into());
        }
    }

    db.execute(
        "DELETE FROM settings WHERE key IN ('connected','email','model','default')",
        [],
    )
    .map_err(|_| "Could not clear ChatGPT settings.")?;

    Ok(())
}

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub struct Lease {
    root: PathBuf,
    owner: String,
}

impl Drop for Lease {
    fn drop(&mut self) {
        if let Ok(db) = db(&self.root) {
            let _ = db.execute(
                "UPDATE refresh_lease SET owner='',expires=0 WHERE id=1 AND owner=?1",
                [&self.owner],
            );
        }
    }
}

pub fn try_lease(root: &Path, owner: &str) -> Result<Option<Lease>, String> {
    let db = db(root)?;
    let now = i64::try_from(now()).map_err(|_| "Could not coordinate ChatGPT session refresh.")?;
    let expires = now
        .checked_add(300)
        .ok_or("Could not coordinate ChatGPT session refresh.")?;
    let updated = db
        .execute(
            "UPDATE refresh_lease SET owner=?1,expires=?2 WHERE id=1 AND expires<?3",
            params![owner, expires, now],
        )
        .map_err(|_| "Could not coordinate ChatGPT session refresh.")?;
    Ok((updated == 1).then(|| Lease {
        root: root.into(),
        owner: owner.into(),
    }))
}
