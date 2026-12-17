// Tables and columns that newer features rely on. Each one is added (ALTER TABLE ... ADD COLUMN) only if it is
// missing, so an existing database keeps its data and needs no manual migration. Nothing is ever
// dropped. Used by db.js at server startup and by the test setup for the test database.
const COLUMNS = [
  {
    // Set when a workspace is moved to the Recycle Bin (NULL = active)
    table: 'workspace',
    column: 'deleted_at',
    definition: 'DATETIME NULL DEFAULT NULL',
  },
  {
    // Last time the task or one of its subtasks changed; used by Rule 3 (inactivity).
    // MariaDB sets it automatically whenever the task row is edited, and the subtask routes set it
    // when a subtask is added, changed or deleted. NULL = never changed since it was created, so
    // the rule falls back to created_at.
    table: 'task',
    column: 'updated_at',
    definition: 'DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP',
  },
];

// Tables added after the original database design. CREATE TABLE IF NOT EXISTS never touches an
// existing table.
const TABLES = [
  // One row per user who saved custom early-alert rules (Settings page); no row = defaults
  `CREATE TABLE IF NOT EXISTS alert_settings (
     user_id int(11) NOT NULL,
     due_soon_enabled tinyint(1) NOT NULL DEFAULT 1,
     due_soon_days int(11) NOT NULL DEFAULT 3,
     inactive_enabled tinyint(1) NOT NULL DEFAULT 1,
     inactive_days int(11) NOT NULL DEFAULT 7,
     high_priority_enabled tinyint(1) NOT NULL DEFAULT 1,
     updated_at datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
     PRIMARY KEY (user_id),
     CONSTRAINT fk_alert_settings_user FOREIGN KEY (user_id) REFERENCES \`user\` (user_id)
       ON DELETE CASCADE ON UPDATE CASCADE
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

// `db` is a mysql2 pool or connection already using the target database
async function addMissingColumns(db) {
  for (const sql of TABLES) await db.query(sql);

  for (const { table, column, definition } of COLUMNS) {
    const [found] = await db.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column]
    );
    if (found.length === 0) {
      await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
      console.log(`Added ${table}.${column} column`);
    }
  }
}

module.exports = { addMissingColumns };
