# API tests

Jest + Supertest tests for the API in `server/`.

## Running

From the `server` folder, with MySQL/MariaDB running (XAMPP):

```
npm test                 # run every test
npm run test:coverage    # same, plus a coverage report (coverage/lcov-report/index.html)
npx jest tests/unit      # only the unit tests (no database needed for the tests themselves)
```

## Folders

| Folder | What it tests | Database |
|---|---|---|
| `unit/` | Pure logic: the early-alert rules (`alertRules.js`) and request helpers (`utils.js`) | not used |
| `api/` | Each endpoint, by sending real HTTP requests to the Express app (`app.js`) with Supertest | test database |

Test names start with an ID (`UT-01`, `API-T03`, …) that can be reused in a test-case table.

## The test database

The tests **never use the real `academic_workspace` database**. They use `academic_workspace_test`
(or `TEST_DB_NAME` if set), and refuse to run if the name doesn't end in `_test`.

- `globalSetup.js` creates the test database and any missing tables from `schema.sql` (same structure, no data).
- `helpers.js` empties every table with `DELETE` before each test, so tests don't affect each other.
- Tests run one file at a time (`--runInBand`) because they share the database.

Tables are never dropped automatically: `DROP TABLE` crashed the XAMPP MariaDB 10.4 server.
After changing a table in the real database, update `schema.sql`, then delete the
`academic_workspace_test` database once (e.g. in phpMyAdmin) so the next run rebuilds it.
