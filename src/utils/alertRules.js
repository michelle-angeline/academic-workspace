// The four deterministic early-alert rules, shared by the Workspace board and the Early Alerts page.

export const DAY = 24 * 60 * 60 * 1000;
export const DUE_SOON_DAYS = 3;
export const INACTIVE_DAYS = 7;

// Rule keys in priority order (the board shows the first match; the alerts page shows them all)
export const RULE_ORDER = ['overdue', 'due', 'inactive', 'priority'];

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// MySQL DATETIME strings ("2026-11-10 00:00:00") -> local Date
export const parseDate = (value) => (value ? new Date(String(value).replace(' ', 'T')) : null);

// Whole days from `today` to `date` (negative when `date` is in the past)
export const daysUntil = (date, today = startOfToday()) => Math.round((date - today) / DAY);

// The user's rule settings from the Settings page (saved in the alert_settings table);
// these are the defaults for a user who never changed them. Rule 1 (Overdue) is always on.
export const DEFAULT_ALERT_SETTINGS = {
  dueSoon: { enabled: true, days: DUE_SOON_DAYS }, // Rule 2: deadline within `days` days
  stalled: { enabled: true, days: INACTIVE_DAYS }, // Rule 3: no activity for `days` days or more
  highPriority: { enabled: true }, // Rule 4: High priority still in To Do
};

// Returns every rule a task matches, in RULE_ORDER, as [{ kind, days }].
// `task` needs: status, priority, deadline (Date | null), lastActivity (Date).
// `settings` holds the user's thresholds and which of Rules 2-4 are switched on.
export function matchRules(task, today = startOfToday(), settings = DEFAULT_ALERT_SETTINGS) {
  if (task.status === 'Done') return [];
  const matches = [];

  // Rule 1 (always on): deadline passed. Rule 2: deadline within settings.dueSoon.days
  const days = task.deadline ? daysUntil(task.deadline, today) : null;
  if (days !== null && days < 0) matches.push({ kind: 'overdue', days: -days });
  else if (days !== null && settings.dueSoon.enabled && days <= settings.dueSoon.days) {
    matches.push({ kind: 'due', days });
  }

  // Rule 4: High priority but not started
  const highNotStarted = settings.highPriority.enabled && task.priority === 'High' && task.status === 'To Do';

  // Rule 3: any unfinished task idle for settings.stalled.days or more, except ones Rule 4 already flags
  const idle = -daysUntil(task.lastActivity, today);
  if (settings.stalled.enabled && idle >= settings.stalled.days && !highNotStarted) {
    matches.push({ kind: 'inactive', days: idle });
  }

  if (highNotStarted) matches.push({ kind: 'priority' });
  return matches;
}
