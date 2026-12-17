import { useEffect, useState } from 'react';
import SignIn from './pages/SignIn/SignIn';
import Register from './pages/Register/Register';
import Dashboard from './pages/Dashboard/Dashboard';
import Settings from './pages/Settings/Settings';
import NewWorkspace from './pages/NewWorkspace/NewWorkspace';
import Workspace from './pages/Workspace/Workspace';
import EarlyAlerts from './pages/EarlyAlerts/EarlyAlerts';
import WeeklyReflection from './pages/WeeklyReflection/WeeklyReflection';
import RecycleBin from './pages/RecycleBin/RecycleBin';
import Subtask from './pages/Subtask/Subtask';
import { listWorkspaces } from './services/workspaces';
import { getUser } from './services/users';
import { getTask } from './services/tasks';
import { clearSession, loadSession, saveSession } from './services/session';

function App() {
  // Session saved before a refresh (ids only), read once on start-up
  const [saved] = useState(loadSession);
  const [page, setPage] = useState(saved ? saved.page : 'signin');
  const [user, setUser] = useState(null);
  // The signed-in user's workspaces for the sidebar; null until loaded
  const [workspaces, setWorkspaces] = useState(null);
  // workspace_id of the workspace open on the Workspace page
  const [openWorkspaceId, setOpenWorkspaceId] = useState(saved ? saved.workspaceId : null);
  // Task row open on the Subtask page
  const [openTask, setOpenTask] = useState(null);
  // True while the saved session's user (and task) are re-loaded from the database after a refresh
  const [restoring, setRestoring] = useState(Boolean(saved));

  // After a refresh: load the user (and the open task) again, then show the page they were on
  useEffect(() => {
    if (!saved) return undefined;
    let cancelled = false;
    Promise.all([getUser(saved.userId), saved.taskId ? getTask(saved.taskId).catch(() => null) : null])
      .then(([savedUser, task]) => {
        if (cancelled) return;
        setUser(savedUser);
        setOpenTask(task);
        // The open task was deleted in the meantime: show its workspace instead
        if (saved.page === 'subtask' && !task) setPage(saved.workspaceId ? 'workspace' : 'dashboard');
      })
      .catch(() => {
        // Account gone or server unreachable: start again from sign-in
        if (cancelled) return;
        clearSession();
        setPage('signin');
      })
      .finally(() => !cancelled && setRestoring(false));
    return () => {
      cancelled = true;
    };
  }, [saved]);

  // Remember the current page, so the next refresh comes back to it
  useEffect(() => {
    if (restoring) return;
    if (user) {
      saveSession({ userId: user.user_id, page, workspaceId: openWorkspaceId, taskId: openTask?.task_id ?? null });
    } else {
      clearSession();
    }
  }, [restoring, user, page, openWorkspaceId, openTask]);

  const userId = user?.user_id;
  useEffect(() => {
    if (userId === undefined) return undefined;
    let cancelled = false;
    listWorkspaces(userId)
      .then((rows) => !cancelled && setWorkspaces(rows))
      .catch(() => !cancelled && setWorkspaces([]));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const signOut = () => {
    setUser(null);
    setWorkspaces(null);
    setPage('signin');
  };

  const addWorkspace = (workspace) => setWorkspaces((list) => [...(list || []), workspace]);
  // Moved to the Recycle Bin: drop it from the sidebar
  const removeWorkspace = (workspaceId) =>
    setWorkspaces((list) => (list || []).filter((w) => w.workspace_id !== workspaceId));
  // Restored from the Recycle Bin: put it back in its original (oldest first) position
  const restoreWorkspace = (workspace) =>
    setWorkspaces((list) => [...(list || []), workspace].sort((a, b) => a.workspace_id - b.workspace_id));

  // navigate('workspace', id) opens a workspace; navigate('subtask', id, taskRow) opens a task's
  // subtasks; other pages take no id
  const navigate = (next, workspaceId = null, task = null) => {
    setPage(next);
    setOpenWorkspaceId(workspaceId);
    setOpenTask(task);
    window.scrollTo(0, 0);
  };

  if (restoring) {
    return (
      <p role="status" style={{ padding: 48, textAlign: 'center', color: '#64748b', fontFamily: 'inherit' }}>
        Loading…
      </p>
    );
  }

  if (page === 'settings' && user) {
    return (
      <Settings user={user} workspaces={workspaces} onUserUpdated={setUser} onNavigate={navigate} onSignOut={signOut} />
    );
  }

  if (page === 'new-workspace' && user) {
    return (
      <NewWorkspace
        user={user}
        workspaces={workspaces}
        onWorkspaceCreated={addWorkspace}
        onNavigate={navigate}
        onSignOut={signOut}
      />
    );
  }

  if (page === 'workspace' && user) {
    return (
      <Workspace
        user={user}
        workspaces={workspaces}
        workspace={workspaces?.find((w) => w.workspace_id === openWorkspaceId)}
        onWorkspaceDeleted={removeWorkspace}
        onNavigate={navigate}
        onSignOut={signOut}
      />
    );
  }

  if (page === 'early-alerts' && user) {
    return <EarlyAlerts user={user} workspaces={workspaces} onNavigate={navigate} onSignOut={signOut} />;
  }

  if (page === 'weekly-reflection' && user) {
    return <WeeklyReflection user={user} workspaces={workspaces} onNavigate={navigate} onSignOut={signOut} />;
  }

  if (page === 'subtask' && user) {
    return (
      <Subtask
        user={user}
        workspaces={workspaces}
        workspace={workspaces?.find((w) => w.workspace_id === openWorkspaceId)}
        task={openTask}
        onNavigate={navigate}
        onSignOut={signOut}
      />
    );
  }

  if (page === 'recycle-bin' && user) {
    return (
      <RecycleBin
        user={user}
        workspaces={workspaces}
        onWorkspaceRestored={restoreWorkspace}
        onNavigate={navigate}
        onSignOut={signOut}
      />
    );
  }

  if (page === 'dashboard' && user) {
    return <Dashboard user={user} workspaces={workspaces} onNavigate={navigate} onSignOut={signOut} />;
  }

  if (page === 'register') {
    return (
      <Register
        onRegistered={(newUser) => {
          alert(`Workspace created for ${newUser.email}`);
          setPage('signin');
        }}
        onSignIn={() => setPage('signin')}
      />
    );
  }

  return (
    <SignIn
      onSignedIn={(signedInUser) => {
        setUser(signedInUser);
        setPage('dashboard');
      }}
      onCreateAccount={() => setPage('register')}
    />
  );
}

export default App;
