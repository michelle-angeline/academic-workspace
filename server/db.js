// Database connection to academic_workspace (equivalent of config.php)
const mysql = require('mysql2/promise');
require('dotenv').config({ quiet: true });

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'academic_workspace',
  waitForConnections: true,
  connectionLimit: 10,
  // Return DATE/DATETIME columns as plain strings instead of JS Date objects
  dateStrings: true,
});

module.exports = pool;

// Adds columns newer features rely on, so an existing database keeps working without a manual
// migration. Equivalent SQL:
//   ALTER TABLE workspace ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL;
// deleted_at is set when a workspace is moved to the Recycle Bin (NULL = active).
async function ensureSchema() {
  const [cols] = await pool.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'workspace' AND COLUMN_NAME = 'deleted_at'`
  );
  if (cols.length === 0) {
    await pool.query('ALTER TABLE workspace ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL');
    console.log('Added workspace.deleted_at column (Recycle Bin)');
  }
}

module.exports.ensureSchema = ensureSchema;
