use super::providers::{Provider, ProviderInput, validate_endpoint};
use rusqlite::{Connection, OptionalExtension, params};
use std::{collections::HashMap, path::Path};

const SERVICE: &str = "dev.agentsdirector.ai";

pub(super) struct Store {
    db: Connection,
}

impl Store {
    pub(super) fn open(root: &Path) -> Result<Self, String> {
        std::fs::create_dir_all(root).map_err(|e| e.to_string())?;
        let db = Connection::open(root.join("ai.sqlite3")).map_err(|e| e.to_string())?;

        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS providers (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                endpoint TEXT NOT NULL,
                model TEXT NOT NULL,
                temperature REAL NOT NULL,
                is_default INTEGER NOT NULL DEFAULT 0,
                has_key INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS prompts (
                operation TEXT PRIMARY KEY,
                template TEXT NOT NULL
            );",
        )
        .map_err(|e| e.to_string())?;

        Ok(Self { db })
    }

    pub(super) fn prompts(&self) -> Result<HashMap<String, String>, String> {
        let mut stmt = self
            .db
            .prepare("SELECT operation,template FROM prompts")
            .map_err(|e| e.to_string())?;

        stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?
            .collect::<Result<HashMap<_, _>, _>>()
            .map_err(|e| e.to_string())
    }

    pub(super) fn prompt(&self, operation: &str) -> Result<Option<String>, String> {
        self.db
            .query_row(
                "SELECT template FROM prompts WHERE operation = ?1",
                [operation],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())
    }

    pub(super) fn save_prompt(
        &self,
        operation: &str,
        template: Option<String>,
    ) -> Result<(), String> {
        if let Some(template) = template {
            self.db
                .execute(
                    "INSERT INTO prompts(operation, template) VALUES(?1, ?2)
                     ON CONFLICT(operation) DO UPDATE SET template = excluded.template",
                    params![operation, template],
                )
                .map_err(|e| e.to_string())?;
        } else {
            self.db
                .execute("DELETE FROM prompts WHERE operation=?1", [operation])
                .map_err(|e| e.to_string())?;
        }

        Ok(())
    }

    pub(super) fn providers(&self) -> Result<Vec<Provider>, String> {
        let mut stmt = self
            .db
            .prepare(
                "SELECT id, name, endpoint, model, temperature, is_default, has_key
                 FROM providers ORDER BY id",
            )
            .map_err(|e| e.to_string())?;

        stmt.query_map([], |row| {
            Ok(Provider {
                id: row.get(0)?,
                name: row.get(1)?,
                endpoint: row.get(2)?,
                model: row.get(3)?,
                temperature: row.get(4)?,
                is_default: row.get(5)?,
                has_key: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
    }

    pub(super) fn clear_default(&self) -> Result<(), String> {
        self.db
            .execute("UPDATE providers SET is_default=0", [])
            .map_err(|_| "Could not update the default provider.")?;
        Ok(())
    }

    pub(super) fn secret(id: i64) -> Result<String, String> {
        key(id)?
            .get_password()
            .map_err(|_| "Could not read the API key from system credentials.".into())
    }

    pub(super) fn save_provider(
        &mut self,
        input: ProviderInput,
        endpoint: &str,
    ) -> Result<i64, String> {
        let tx = self.db.transaction().map_err(|e| e.to_string())?;

        let id = match input.id {
            Some(id) => {
                if input.api_key.as_ref().is_none_or(|key| key.is_empty()) && !input.clear_key {
                    let saved: Option<(String, bool)> = tx
                        .query_row(
                            "SELECT endpoint, has_key FROM providers WHERE id=?1",
                            [id],
                            |row| Ok((row.get(0)?, row.get(1)?)),
                        )
                        .optional()
                        .map_err(|e| e.to_string())?;

                    if let Some((saved_endpoint, true)) = saved
                        && !validate_endpoint(&saved_endpoint)
                            .is_ok_and(|saved| saved.as_str() == endpoint)
                    {
                        return Err("The endpoint changed. Enter an API key for the new endpoint or remove the stored key before saving.".into());
                    }
                }

                let updated = tx
                    .execute(
                        "UPDATE providers SET name=?1, endpoint=?2, model=?3, temperature=?4
                         WHERE id=?5",
                        params![
                            input.name.trim(),
                            endpoint,
                            input.model.trim(),
                            input.temperature,
                            id
                        ],
                    )
                    .map_err(|e| e.to_string())?;

                if updated == 0 {
                    return Err("Provider no longer exists.".into());
                }

                id
            }
            None => {
                tx.execute(
                    "INSERT INTO providers(name,endpoint,model,temperature) VALUES (?1,?2,?3,?4)",
                    params![
                        input.name.trim(),
                        endpoint,
                        input.model.trim(),
                        input.temperature
                    ],
                )
                .map_err(|e| e.to_string())?;
                tx.last_insert_rowid()
            }
        };

        if let Some(password) = input.api_key.filter(|v| !v.is_empty()) {
            key(id)?
                .set_password(&password)
                .map_err(|_| "Could not store the API key in system credentials.".to_string())?;
            tx.execute("UPDATE providers SET has_key=1 WHERE id=?1", [id])
                .map_err(|e| e.to_string())?;
        } else if input.clear_key {
            delete_key(id)?;
            tx.execute("UPDATE providers SET has_key=0 WHERE id=?1", [id])
                .map_err(|e| e.to_string())?;
        }

        if input.is_default {
            tx.execute("UPDATE providers SET is_default=(id=?1)", [id])
                .map_err(|e| e.to_string())?;
        }

        tx.commit().map_err(|e| e.to_string())?;
        Ok(id)
    }

    pub(super) fn delete_provider(&self, id: i64) -> Result<(), String> {
        let provider = self
            .providers()?
            .into_iter()
            .find(|p| p.id == id)
            .ok_or("Provider no longer exists.")?;

        if provider.has_key {
            delete_key(id)?;
        }

        self.db
            .execute("DELETE FROM providers WHERE id=?1", [id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

fn key(id: i64) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, &id.to_string())
        .map_err(|_| "Credential storage is unavailable.".to_string())
}

fn delete_key(id: i64) -> Result<(), String> {
    match key(id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Could not remove the API key from system credentials.".into()),
    }
}
