// Runs once before the whole test run (Jest "globalSetup"): creates the test database if needed
// and rebuilds every table from schema.sql, so each run starts from the same empty state.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { testDbName } = require('./testDb');
const { addMissingColumns } = require('../schemaUpdates');

module.exports = async function globalSetup() {
  const dbName = testDbName();
  let conn;
  try {
    conn = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      multipleStatements: true,
    });
  } catch (err) {
    throw new Error(`Tests need MySQL/MariaDB running (${err.code}). Start it and check server/.env.`);
  }

  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`USE \`${dbName}\``);
    await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    // Tables made by an older schema.sql still exist (they're never dropped), so add new columns
    await addMissingColumns(conn);
  } finally {
    await conn.end();
  }
};
