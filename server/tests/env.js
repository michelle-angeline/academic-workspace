// Runs before every test file (Jest "setupFiles"), before db.js is loaded:
// points the app's database pool at the test database instead of the real one.
const { testDbName } = require('./testDb');

process.env.DB_NAME = testDbName();
