// Columns that newer features rely on. Each one is added (ALTER TABLE ... ADD COLUMN) only if it is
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

// `db` is a mysql2 pool or connection already using the target database
async function addMissingColumns(db) {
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
