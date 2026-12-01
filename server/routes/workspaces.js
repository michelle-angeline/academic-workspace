const express = require('express');
const pool = require('../db');
const { missingFields, buildUpdate } = require('../utils');

const UPDATABLE_FIELDS = ['workspace_name', 'description'];

// Trims the text fields and turns an empty description into NULL. Returns { values } or { error }.
function cleanWorkspace(body) {
  const values = {};
  for (const field of UPDATABLE_FIELDS) {
    if (body[field] === undefined) continue;
    let value = body[field];
    if (typeof value === 'string') value = value.trim();
    if (field === 'description' && value === '') value = null;
    values[field] = value;
  }

  if (values.workspace_name !== undefined && !values.workspace_name) return { error: 'workspace_name cannot be empty' };
  if (values.workspace_name?.length > 150) return { error: 'workspace_name must be 150 characters or fewer' };
  return { values };
}

const router = express.Router();

// GET /api/workspaces?user_id=1             - active workspaces, oldest first
// GET /api/workspaces?user_id=1&deleted=1   - workspaces in the Recycle Bin, most recently deleted
//                                             first, each with its task_count
router.get('/', async (req, res) => {
  const inBin = req.query.deleted === '1' || req.query.deleted === 'true';
  const conditions = [inBin ? 'w.deleted_at IS NOT NULL' : 'w.deleted_at IS NULL'];
  const params = [];
  if (req.query.user_id) {
    conditions.push('w.user_id = ?');
    params.push(req.query.user_id);
  }
  const sql = inBin
    ? `SELECT w.*, (SELECT COUNT(*) FROM task t WHERE t.workspace_id = w.workspace_id) AS task_count
         FROM workspace w WHERE ${conditions.join(' AND ')} ORDER BY w.deleted_at DESC, w.workspace_id DESC`
    : `SELECT w.* FROM workspace w WHERE ${conditions.join(' AND ')} ORDER BY w.workspace_id`;
  const [rows] = await pool.query(sql, params);
  res.json(rows);
});

// GET /api/workspaces/:id
router.get('/:id', async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM workspace WHERE workspace_id = ?', [req.params.id]);
  if (rows.length === 0) return res.status(404).json({ error: 'Workspace not found' });
  res.json(rows[0]);
});

// POST /api/workspaces  (create_workspace)
router.post('/', async (req, res) => {
  const missing = missingFields(req.body, ['workspace_name', 'user_id']);
  if (missing.length) return res.status(400).json({ error: 'Missing fields', fields: missing });

  const { values, error } = cleanWorkspace(req.body);
  if (error) return res.status(400).json({ error });

  const columns = [...Object.keys(values), 'user_id'];
  const [result] = await pool.query(
    `INSERT INTO workspace (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    [...Object.values(values), req.body.user_id]
  );
  const [rows] = await pool.query('SELECT * FROM workspace WHERE workspace_id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
});

// PUT /api/workspaces/:id  (update_workspace)
router.put('/:id', async (req, res) => {
  const cleaned = cleanWorkspace(req.body);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });

  const { setClause, values } = buildUpdate(cleaned.values, UPDATABLE_FIELDS);
  if (!setClause) return res.status(400).json({ error: 'No fields to update' });

  const [result] = await pool.query(`UPDATE workspace SET ${setClause} WHERE workspace_id = ?`, [
    ...values,
    req.params.id,
  ]);
  if (result.affectedRows === 0) return res.status(404).json({ error: 'Workspace not found' });
  res.json({ message: 'Workspace updated' });
});

// POST /api/workspaces/:id/restore  - moves a workspace out of the Recycle Bin and returns it
router.post('/:id/restore', async (req, res) => {
  const [result] = await pool.query(
    'UPDATE workspace SET deleted_at = NULL WHERE workspace_id = ? AND deleted_at IS NOT NULL',
    [req.params.id]
  );
  if (result.affectedRows === 0) return res.status(404).json({ error: 'Workspace not found in the Recycle Bin' });
  const [rows] = await pool.query('SELECT * FROM workspace WHERE workspace_id = ?', [req.params.id]);
  res.json(rows[0]);
});

// DELETE /api/workspaces/:id  (delete_workspace) - moves the workspace to the Recycle Bin.
// Its tasks are kept, so restoring brings everything back.
// DELETE /api/workspaces/:id?permanent=1 - deletes a binned workspace for good; cascades to its tasks.
router.delete('/:id', async (req, res) => {
  const permanent = req.query.permanent === '1' || req.query.permanent === 'true';
  if (permanent) {
    const [result] = await pool.query('DELETE FROM workspace WHERE workspace_id = ? AND deleted_at IS NOT NULL', [
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Workspace not found in the Recycle Bin' });
    return res.json({ message: 'Workspace permanently deleted' });
  }

  const [result] = await pool.query(
    'UPDATE workspace SET deleted_at = NOW() WHERE workspace_id = ? AND deleted_at IS NULL',
    [req.params.id]
  );
  if (result.affectedRows === 0) return res.status(404).json({ error: 'Workspace not found' });
  res.json({ message: 'Workspace moved to the Recycle Bin' });
});

module.exports = router;
