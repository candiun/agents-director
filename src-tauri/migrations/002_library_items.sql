ALTER TABLE templates ADD COLUMN kind TEXT NOT NULL DEFAULT 'template' CHECK (kind IN ('template', 'snippet', 'blueprint'));
ALTER TABLE templates ADD COLUMN pending_deletion INTEGER NOT NULL DEFAULT 0;
PRAGMA user_version = 2;
