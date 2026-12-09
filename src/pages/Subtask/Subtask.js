import { useEffect, useMemo, useState } from 'react';
import AppLayout from '../../components/AppLayout/AppLayout';
import {
  ArrowRightIcon,
  CalendarIcon,
  CheckIcon,
  ChevronRightIcon,
  FileTextIcon,
  FlagIcon,
  FolderIcon,
  PenLineIcon,
  PieChartIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  XIcon,
} from '../../components/Icons';
import {
  createSubtask,
  deleteSubtask,
  listSubtasks,
  renameSubtask,
  setSubtaskDone,
} from '../../services/subtasks';
import { parseDate } from '../../utils/alertRules';
import './Subtask.css';

// Turns a subtask row from the API into what the page works with
const toSubtask = (row) => ({ id: row.subtask_id, title: row.title, done: row.status === 'Done' });

// Shown when the page is opened without a task
const SAMPLE_TASK = {
  title: 'Task Name',
  deadline: '2026-12-20 00:00:00',
  priority: 'High',
  status: 'In Progress',
  notes: '14 papers reviewed so far; need to group remaining 6 by methodology and update synthesis table.',
};

const FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'todo', label: 'To Do', test: (s) => !s.done },
  { key: 'done', label: 'Completed', test: (s) => s.done },
];

// "20 Dec 2026"
const formatDate = (value) => {
  const date = parseDate(value);
  return date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No deadline';
};

// ---------- Components ----------

function SubtaskRow({ subtask, onToggle, onRename, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(subtask.title);

  const save = () => {
    const title = draft.trim();
    if (title && title !== subtask.title) onRename(subtask.id, title);
    else setDraft(subtask.title);
    setEditing(false);
  };

  const cancel = () => {
    setDraft(subtask.title);
    setEditing(false);
  };

  return (
    <li className={`st-item ${subtask.done ? 'st-item--done' : ''}`}>
      <label className="st-check">
        <input
          type="checkbox"
          checked={subtask.done}
          onChange={() => onToggle(subtask.id)}
          aria-label={`Mark "${subtask.title}" as ${subtask.done ? 'not done' : 'done'}`}
        />
        <span className="st-check__box" aria-hidden="true">
          {subtask.done && <CheckIcon width={12} height={12} strokeWidth={3.5} />}
        </span>
      </label>

      {editing ? (
        <form
          className="st-item__edit"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            className="st-item__input"
            value={draft}
            autoFocus
            maxLength={200}
            aria-label="Subtask title"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && cancel()}
          />
          <button type="submit" className="st-btn st-btn--primary st-btn--sm" disabled={!draft.trim()}>
            Save
          </button>
          <button type="button" className="st-icon-btn" onClick={cancel} aria-label="Cancel editing" title="Cancel">
            <XIcon width={14} height={14} />
          </button>
        </form>
      ) : (
        <span className="st-item__title">{subtask.title}</span>
      )}

      {!editing && (
        <div className="st-item__actions">
          {/* Completed subtasks can only be deleted, not renamed */}
          {!subtask.done && (
            <button
              type="button"
              className="st-icon-btn"
              onClick={() => {
                setDraft(subtask.title);
                setEditing(true);
              }}
              aria-label={`Edit "${subtask.title}"`} title="Edit subtask">
              <PenLineIcon width={14} height={14} />
            </button>
          )}
          <button
            type="button"
            className="st-icon-btn st-icon-btn--danger"
            onClick={() => onDelete(subtask.id)}
            aria-label={`Delete "${subtask.title}"`}
            title="Delete subtask"
          >
            <TrashIcon width={14} height={14} />
          </button>
        </div>
      )}
    </li>
  );
}

// `workspace` and `task` (a task row from the API) are the task being viewed; without them the
// page shows the sample task from the design.
function Subtask({ user, workspaces, workspace, task, onNavigate, onSignOut }) {
  const view = task || SAMPLE_TASK;
  const workspaceName = workspace?.workspace_name || 'Workspace Name';

  const taskId = task?.task_id;

  const [subtasks, setSubtasks] = useState([]);
  const [loading, setLoading] = useState(Boolean(taskId));
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [saving, setSaving] = useState(false);

  // Load this task's subtasks from the database
  useEffect(() => {
    if (!taskId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    listSubtasks(taskId)
      .then((rows) => !cancelled && setSubtasks(rows.map(toSubtask)))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  const doneCount = subtasks.filter((s) => s.done).length;
  const pct = subtasks.length ? Math.round((doneCount / subtasks.length) * 100) : 0;
  const counts = { all: subtasks.length, todo: subtasks.length - doneCount, done: doneCount };

  // Unfinished first, then completed; newest first within each group
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const { test } = FILTERS.find((f) => f.key === filter);
    return subtasks
      .filter((s) => test(s) && (!q || s.title.toLowerCase().includes(q)))
      .sort((a, b) => Number(a.done) - Number(b.done) || b.id - a.id);
  }, [subtasks, filter, query]);

  const patch = (id, changes) => setSubtasks((list) => list.map((s) => (s.id === id ? { ...s, ...changes } : s)));

  // Each change is saved to the database first; the list only changes once the save succeeds
  const run = async (action) => {
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggle = (id) => {
    const done = !subtasks.find((s) => s.id === id).done;
    run(async () => {
      await setSubtaskDone(id, done);
      patch(id, { done });
    });
  };

  const rename = (id, title) =>
    run(async () => {
      await renameSubtask(id, title);
      patch(id, { title });
    });

  const remove = (id) =>
    run(async () => {
      await deleteSubtask(id);
      setSubtasks((list) => list.filter((s) => s.id !== id));
    });

  const addSubtask = async (e) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || !taskId || saving) return;
    setSaving(true);
    await run(async () => {
      const row = await createSubtask(taskId, title);
      setSubtasks((list) => [...list, toSubtask(row)]);
      setNewTitle('');
      setAdding(false);
    });
    setSaving(false);
  };

  const backToWorkspace = () =>
    workspace ? onNavigate('workspace', workspace.workspace_id) : onNavigate('dashboard');

  return (
    <AppLayout
      user={user}
      workspaces={workspaces}
      active="workspace"
      activeWorkspaceId={workspace?.workspace_id}
      onNavigate={onNavigate}
      onSignOut={onSignOut}
    >
      <main className="dash-content st-content">
        <span className="st-glow st-glow--blue" aria-hidden="true" />
        <span className="st-glow st-glow--mint" aria-hidden="true" />

        {/* ---------- Breadcrumb ---------- */}
        <nav className="st-topline" aria-label="Breadcrumb">
          <button type="button" className="st-back" onClick={backToWorkspace}>
            <ArrowRightIcon width={14} height={14} className="st-back__icon" /> Back to Workspace
          </button>
          <p className="st-breadcrumb">
            <button type="button" className="st-breadcrumb__link" onClick={backToWorkspace}>
              {workspaceName}
            </button>
            <ChevronRightIcon width={10} height={10} strokeWidth={3} className="st-breadcrumb__sep" />
            <span className="st-breadcrumb__current" aria-current="page">{view.title}</span>
          </p>
        </nav>

        {/* ---------- Task summary ---------- */}
        <header className="st-hero">
          <div className="st-hero__top">
            <div className="st-hero__text">
              <h1 className="st-title">{view.title}</h1>
              <dl className="st-meta">
                <div>
                  <dt><FolderIcon width={14} height={14} /> Workspace:</dt>
                  <dd>{workspaceName}</dd>
                </div>
                <div>
                  <dt><CalendarIcon width={14} height={14} className="st-meta__icon--blue" /> Deadline:</dt>
                  <dd>{formatDate(view.deadline)}</dd>
                </div>
                <div>
                  <dt><FlagIcon width={14} height={14} className="st-meta__icon--red" /> Priority:</dt>
                  <dd>{view.priority}</dd>
                </div>
                <div>
                  <dt><PieChartIcon width={14} height={14} className="st-meta__icon--blue" /> Status:</dt>
                  <dd>{view.status}</dd>
                </div>
              </dl>
            </div>
            <button
              type="button"
              className="st-btn st-btn--primary"
              onClick={() => setAdding(true)}
              disabled={!taskId}
              title={taskId ? undefined : 'Open a task from a workspace to add subtasks'}
            >
              <PlusIcon width={12} height={12} strokeWidth={3} /> Add Subtask
            </button>
          </div>

          <div className="st-progress">
            <div className="st-progress__head">
              <span>
                Subtasks Progress: {doneCount} / {subtasks.length} completed ({pct}%)
              </span>
              <span className="st-progress__pct">{pct}%</span>
            </div>
            <div
              className="st-progress__bar"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Subtasks completed"
            >
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>

          {view.notes && (
            <p className="st-note">
              <FileTextIcon width={14} height={14} className="st-note__icon" />
              <span>
                <strong>Task Note:</strong> {view.notes}
              </span>
            </p>
          )}
        </header>

        {/* ---------- Search & filters ---------- */}
        <section className="st-toolbar" aria-label="Subtask filters">
          <label className="st-search">
            <SearchIcon width={14} height={14} />
            <input
              type="search"
              placeholder="Search subtasks..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="st-tabs" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`st-tab ${filter === f.key ? 'st-tab--on' : ''}`}
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
              >
                {f.label} ({counts[f.key]})
              </button>
            ))}
          </div>
        </section>

        {error && (
          <p className="st-error" role="alert">
            {error}
          </p>
        )}

        {/* ---------- Subtask list ---------- */}
        {adding && (
          <form className="st-add" onSubmit={addSubtask}>
            <input
              value={newTitle}
              autoFocus
              maxLength={200}
              placeholder="New subtask..."
              aria-label="New subtask title"
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
            />
            <button type="submit" className="st-btn st-btn--primary" disabled={!newTitle.trim() || saving}>
              {saving ? 'Adding...' : 'Add'}
            </button>
            <button
              type="button"
              className="st-icon-btn"
              onClick={() => {
                setAdding(false);
                setNewTitle('');
              }}
              aria-label="Cancel"
            >
              <XIcon width={14} height={14} />
            </button>
          </form>
        )}

        <ul className="st-list" aria-label="Subtasks">
          {visible.map((s) => (
            <SubtaskRow key={s.id} subtask={s} onToggle={toggle} onRename={rename} onDelete={remove} />
          ))}
        </ul>
        {!loading && visible.length === 0 && (
          <p className="st-empty">
            {query.trim()
              ? 'No subtasks match your search.'
              : subtasks.length === 0
                ? 'No subtasks yet. Click "Add Subtask" to break this task into smaller steps.'
                : 'No subtasks here yet.'}
          </p>
        )}
        {loading && <p className="st-empty">Loading subtasks...</p>}
      </main>
    </AppLayout>
  );
}

export default Subtask;
