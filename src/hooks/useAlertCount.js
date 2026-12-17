import { useEffect, useState } from 'react';
import { ALERTS_CHANGED_EVENT, syncAlerts } from '../services/alerts';
import { TASKS_CHANGED_EVENT } from '../services/tasks';

// Counts the user's early alerts: all of them, or only unread ones with { unreadOnly: true } (the
// sidebar badge). The server runs the alert rules and saves the results to the alert table (same
// data as the Early Alerts page). Returns null until loaded (or on failure). Recounts whenever the
// workspace list changes, a task is created, edited or deleted, or an alert is marked read / unread
// (including "Mark all as read").
export default function useAlertCount(user, workspaces, { unreadOnly = false } = {}) {
  const [count, setCount] = useState(null);
  const [version, setVersion] = useState(0);
  const userId = user?.user_id;

  useEffect(() => {
    const onChange = () => setVersion((v) => v + 1);
    window.addEventListener(TASKS_CHANGED_EVENT, onChange);
    window.addEventListener(ALERTS_CHANGED_EVENT, onChange);
    return () => {
      window.removeEventListener(TASKS_CHANGED_EVENT, onChange);
      window.removeEventListener(ALERTS_CHANGED_EVENT, onChange);
    };
  }, []);

  useEffect(() => {
    if (!userId || !workspaces) return undefined;
    let cancelled = false;
    syncAlerts(userId)
      .then((alerts) => {
        if (cancelled) return;
        setCount(unreadOnly ? alerts.filter((a) => !Number(a.is_read)).length : alerts.length);
      })
      .catch(() => !cancelled && setCount(null));
    return () => {
      cancelled = true;
    };
  }, [userId, workspaces, version, unreadOnly]);

  return count;
}
