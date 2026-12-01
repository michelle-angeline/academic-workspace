import { apiError, request } from './api';

// Creates a workspace owned by the user (POST /api/workspaces) and returns the saved row.
export async function createWorkspace(userId, workspace) {
  const { res, data } = await request('/api/workspaces', {
    method: 'POST',
    json: { ...workspace, user_id: userId },
  });
  if (res.ok) return data;
  throw apiError(res, data, 'Could not create the workspace. Please try again.');
}

// Lists the user's workspaces, oldest first (GET /api/workspaces?user_id=...).
export async function listWorkspaces(userId) {
  const { res, data } = await request(`/api/workspaces?user_id=${encodeURIComponent(userId)}`);
  if (res.ok) return data;
  throw apiError(res, data, 'Could not load your workspaces.');
}

// Lists the user's workspaces in the Recycle Bin, most recently deleted first, each with task_count.
export async function listDeletedWorkspaces(userId) {
  const { res, data } = await request(`/api/workspaces?user_id=${encodeURIComponent(userId)}&deleted=1`);
  if (!res.ok) throw apiError(res, data, 'Could not load the Recycle Bin.');
  // A server started before the Recycle Bin existed ignores ?deleted=1 and returns every active
  // workspace (rows without a deleted_at field). Never show those as deleted.
  if (data.some((w) => !('deleted_at' in w))) {
    throw new Error('The server is out of date. Restart the API server to use the Recycle Bin.');
  }
  return data.filter((w) => w.deleted_at);
}

// Moves a workspace (and its tasks) to the Recycle Bin (DELETE /api/workspaces/:id).
export async function deleteWorkspace(workspaceId) {
  const { res, data } = await request(`/api/workspaces/${workspaceId}`, { method: 'DELETE' });
  if (res.ok) return;
  throw apiError(res, data, 'Could not delete the workspace. Please try again.');
}

// Brings a workspace back from the Recycle Bin and returns the restored row.
export async function restoreWorkspace(workspaceId) {
  const { res, data } = await request(`/api/workspaces/${workspaceId}/restore`, { method: 'POST' });
  if (res.ok) return data;
  throw apiError(res, data, 'Could not restore the workspace. Please try again.');
}

// Permanently deletes a workspace in the Recycle Bin, together with its tasks. Cannot be undone.
export async function deleteWorkspacePermanently(workspaceId) {
  const { res, data } = await request(`/api/workspaces/${workspaceId}?permanent=1`, { method: 'DELETE' });
  if (res.ok) return;
  throw apiError(res, data, 'Could not permanently delete the workspace. Please try again.');
}
