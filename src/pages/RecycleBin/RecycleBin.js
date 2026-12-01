import { useEffect, useState } from 'react';
import AppLayout from '../../components/AppLayout/AppLayout';
import { CalendarIcon, FolderIcon, ListChecksIcon, RotateCcwIcon, TrashIcon } from '../../components/Icons';
import { parseDate } from '../../utils/alertRules';
import { deleteWorkspacePermanently, listDeletedWorkspaces, restoreWorkspace } from '../../services/workspaces';
import './RecycleBin.css';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const formatDeleted = (value) => {
  const date = parseDate(value);
  if (!date || Number.isNaN(date.getTime())) return 'recently';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

// One workspace in the bin, with Restore and a confirmed Delete Forever
function BinCard({ workspace, onRestore, onDeleteForever }) {
  // null | 'restoring' | 'confirm' | 'deleting'
  const [state, setState] = useState(null);
  const [error, setError] = useState('');

  const run = async (busyState, action, fallbackState) => {
    setState(busyState);
    setError('');
    try {
      await action(workspace);
    } catch (err) {
      setError(err.message);
      setState(fallbackState);
    }
  };

  const busy = state === 'restoring' || state === 'deleting';
  const taskCount = Number(workspace.task_count) || 0;

  return (
    <article className="rb-card">
      <div className="rb-card__head">
        <span className="rb-card__icon">
          <FolderIcon width={16} height={16} />
        </span>
        <div className="rb-card__info">
          <h3 className="rb-card__title">{workspace.workspace_name}</h3>
          {workspace.description && <p className="rb-card__description">{workspace.description}</p>}
        </div>
      </div>

      <div className="rb-card__meta">
        <span>
          <CalendarIcon width={12} height={12} /> Deleted {formatDeleted(workspace.deleted_at)}
        </span>
        <span>
          <ListChecksIcon width={12} height={12} /> {plural(taskCount, 'task')}
        </span>
      </div>

      {error && (
        <p className="rb-card__error" role="alert">
          {error}
        </p>
      )}

      {state === 'confirm' || state === 'deleting' ? (
        <div className="rb-card__confirm" role="alertdialog" aria-label="Confirm permanent delete">
          <p>
            Permanently delete this workspace and its {plural(taskCount, 'task')}? <strong>This cannot be undone.</strong>
          </p>
          <div className="rb-card__actions">
            <button type="button" className="rb-btn rb-btn--soft" onClick={() => setState(null)} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className="rb-btn rb-btn--danger-solid"
              onClick={() => run('deleting', onDeleteForever, 'confirm')}
              disabled={busy}
            >
              {state === 'deleting' ? 'Deleting…' : 'Delete Forever'}
            </button>
          </div>
        </div>
      ) : (
        <div className="rb-card__actions">
          <button
            type="button"
            className="rb-btn rb-btn--primary"
            onClick={() => run('restoring', onRestore, null)}
            disabled={busy}
          >
            <RotateCcwIcon width={12} height={12} /> {state === 'restoring' ? 'Restoring…' : 'Restore'}
          </button>
          <button
            type="button"
            className="rb-btn rb-btn--danger"
            onClick={() => {
              setError('');
              setState('confirm');
            }}
            disabled={busy}
          >
            <TrashIcon width={12} height={12} /> Delete Forever
          </button>
        </div>
      )}
    </article>
  );
}

function RecycleBin({ user, workspaces, onWorkspaceRestored, onNavigate, onSignOut }) {
  // null while loading
  const [binned, setBinned] = useState(null);
  const [loadError, setLoadError] = useState('');

  const userId = user?.user_id;
  useEffect(() => {
    if (userId === undefined) return undefined;
    let cancelled = false;
    setLoadError('');
    listDeletedWorkspaces(userId)
      .then((rows) => !cancelled && setBinned(rows))
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err.message);
        setBinned([]);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const removeFromBin = (id) => setBinned((list) => list.filter((w) => w.workspace_id !== id));

  const handleRestore = async (workspace) => {
    const restored = await restoreWorkspace(workspace.workspace_id);
    removeFromBin(workspace.workspace_id);
    onWorkspaceRestored(restored);
  };

  const handleDeleteForever = async (workspace) => {
    await deleteWorkspacePermanently(workspace.workspace_id);
    removeFromBin(workspace.workspace_id);
  };

  return (
    <AppLayout
      user={user}
      workspaces={workspaces}
      active="recycle-bin"
      onNavigate={onNavigate}
      onSignOut={onSignOut}
    >
      <main className="dash-content rb-content">
        <span className="rb-orb" aria-hidden="true" />

        <header className="rb-header">
          <div>
            <h1 className="rb-title">Recycle Bin</h1>
            <p className="rb-intro">
              Deleted workspaces are kept here with all their tasks. Restore one to bring it back to your sidebar, or
              delete it forever.
            </p>
          </div>
          {binned && binned.length > 0 && (
            <span className="rb-count">{plural(binned.length, 'workspace')}</span>
          )}
        </header>

        {loadError && (
          <p className="rb-load-error" role="alert">
            {loadError}
          </p>
        )}

        {binned === null && <p className="rb-empty">Loading Recycle Bin…</p>}

        {binned?.length === 0 && !loadError && (
          <div className="rb-empty rb-empty--card">
            <span className="rb-empty__icon">
              <TrashIcon width={22} height={22} />
            </span>
            <p className="rb-empty__title">The Recycle Bin is empty</p>
            <p>Workspaces you delete will show up here.</p>
          </div>
        )}

        {binned?.length > 0 && (
          <section className="rb-grid" aria-label="Deleted workspaces">
            {binned.map((w) => (
              <BinCard
                key={w.workspace_id}
                workspace={w}
                onRestore={handleRestore}
                onDeleteForever={handleDeleteForever}
              />
            ))}
          </section>
        )}
      </main>
    </AppLayout>
  );
}

export default RecycleBin;
