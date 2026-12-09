-- M-10: Role-Based Menu Link and Action-Level Permission Management
-- Maintains independent Menu Link Access (can_menu_access) and Functional Action Permissions
-- (can_read, can_create, can_update, can_delete, can_approve) per (role_id, menu_key).

CREATE TABLE IF NOT EXISTS gapmc.role_menu_permissions (
  role_id TEXT NOT NULL,
  menu_key TEXT NOT NULL,
  can_menu_access BOOLEAN NOT NULL DEFAULT FALSE,
  can_read BOOLEAN NOT NULL DEFAULT FALSE,
  can_create BOOLEAN NOT NULL DEFAULT FALSE,
  can_update BOOLEAN NOT NULL DEFAULT FALSE,
  can_delete BOOLEAN NOT NULL DEFAULT FALSE,
  can_approve BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TEXT,
  PRIMARY KEY (role_id, menu_key)
);

CREATE INDEX IF NOT EXISTS role_menu_permissions_role_id_idx
  ON gapmc.role_menu_permissions (role_id);

CREATE INDEX IF NOT EXISTS role_menu_permissions_menu_key_idx
  ON gapmc.role_menu_permissions (menu_key);
