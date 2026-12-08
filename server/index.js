// Starts the API server. The app itself (routes, middleware) is built in app.js.
require('dotenv').config({ quiet: true });
const app = require('./app');
const pool = require('./db');

const PORT = process.env.PORT || 5000;
app.listen(PORT, async () => {
  console.log(`API running on http://localhost:${PORT}`);
  try {
    await pool.query('SELECT 1');
    console.log('Connected to MySQL database:', process.env.DB_NAME);
    await pool.ensureSchema();
  } catch (err) {
    console.error('Could not connect to MySQL:', err.code, err.message);
    console.error('Check that MySQL is running and the settings in server/.env are correct.');
  }
});
