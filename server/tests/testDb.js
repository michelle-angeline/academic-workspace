// Picks the database the tests use, and refuses anything that isn't clearly a test database,
// so a test run can never empty the real academic_workspace database.
require('dotenv').config({ quiet: true }); // DB_HOST / DB_USER / DB_PASSWORD from server/.env

function testDbName() {
  const name = process.env.TEST_DB_NAME || 'academic_workspace_test';
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to run tests against "${name}": the test database name must end with "_test".`);
  }
  return name;
}

module.exports = { testDbName };
