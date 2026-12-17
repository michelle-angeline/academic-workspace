import { apiError, request } from './api';
import { DEFAULT_ALERT_SETTINGS } from '../utils/alertRules';

// The user's early-alert rule settings (Settings page), saved in the alert_settings table.
// Shape: { dueSoon: { enabled, days }, stalled: { enabled, days }, highPriority: { enabled } }

// Fired on window after the settings are saved, so badges and boards re-check their alerts
export const ALERT_SETTINGS_CHANGED_EVENT = 'athena:alert-settings-changed';

// Last loaded settings per user, so every page doesn't ask the server again
const cache = new Map();

const pick = ({ dueSoon, stalled, highPriority }) => ({ dueSoon, stalled, highPriority });

// GET /api/users/:id/alert-settings -> { settings, saved } (saved is false when still on defaults)
export async function getAlertSettings(userId) {
  const { res, data } = await request(`/api/users/${encodeURIComponent(userId)}/alert-settings`);
  if (!res.ok) throw apiError(res, data, 'Could not load your alert rules.');
  const settings = pick(data);
  cache.set(userId, settings);
  return { settings, saved: Boolean(data.saved) };
}

// PUT /api/users/:id/alert-settings -> the saved settings
export async function saveAlertSettings(userId, settings) {
  const { res, data } = await request(`/api/users/${encodeURIComponent(userId)}/alert-settings`, {
    method: 'PUT',
    json: pick(settings),
  });
  if (!res.ok) throw apiError(res, data, 'Could not save your alert rules. Please try again.');
  const saved = pick(data);
  cache.set(userId, saved);
  window.dispatchEvent(new Event(ALERT_SETTINGS_CHANGED_EVENT));
  return saved;
}

// Settings already loaded for this user, or the defaults
export const cachedAlertSettings = (userId) => cache.get(userId) || DEFAULT_ALERT_SETTINGS;
