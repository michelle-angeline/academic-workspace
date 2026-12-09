import { apiError, request } from './api';

// A subtask counts as done when its status is 'Done'; unticking puts it back to 'To Do'.
const statusFor = (done) => (done ? 'Done' : 'To Do');

// Lists a task's subtasks (GET /api/subtasks?task_id=...).
export async function listSubtasks(taskId) {
  const { res, data } = await request(`/api/subtasks?task_id=${encodeURIComponent(taskId)}`);
  if (res.ok) return data;
  throw apiError(res, data, 'Could not load subtasks.');
}

// Creates a subtask under a task (POST /api/subtasks) and returns the saved row.
export async function createSubtask(taskId, title) {
  const { res, data } = await request('/api/subtasks', {
    method: 'POST',
    json: { task_id: taskId, title: title.trim(), status: 'To Do' },
  });
  if (res.ok) return data;
  throw apiError(res, data, 'Could not add the subtask. Please try again.');
}

// Renames a subtask (PUT /api/subtasks/:id).
export async function renameSubtask(subtaskId, title) {
  const { res, data } = await request(`/api/subtasks/${subtaskId}`, {
    method: 'PUT',
    json: { title: title.trim() },
  });
  if (res.ok) return;
  throw apiError(res, data, 'Could not rename the subtask. Please try again.');
}

// Ticks or unticks a subtask (PATCH /api/subtasks/:id/status).
export async function setSubtaskDone(subtaskId, done) {
  const { res, data } = await request(`/api/subtasks/${subtaskId}/status`, {
    method: 'PATCH',
    json: { status: statusFor(done) },
  });
  if (res.ok) return;
  throw apiError(res, data, 'Could not update the subtask. Please try again.');
}

// Deletes a subtask (DELETE /api/subtasks/:id).
export async function deleteSubtask(subtaskId) {
  const { res, data } = await request(`/api/subtasks/${subtaskId}`, { method: 'DELETE' });
  if (res.ok) return;
  throw apiError(res, data, 'Could not delete the subtask. Please try again.');
}
