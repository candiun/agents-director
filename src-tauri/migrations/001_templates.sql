CREATE TABLE templates (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    pending_markdown TEXT
);
PRAGMA user_version = 1;
