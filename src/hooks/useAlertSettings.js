import { useEffect, useState } from 'react';
import { ALERT_SETTINGS_CHANGED_EVENT, cachedAlertSettings, getAlertSettings } from '../services/alertSettings';

// The signed-in user's early-alert rule settings (thresholds and which rules are on), for pages
// that check alerts in the browser (Workspace board, Dashboard, Weekly Reflection, Early Alerts).
// Starts from the last loaded settings (or the defaults), then loads the saved ones from the
// database, and updates again whenever they are saved on the Settings page.
export default function useAlertSettings(user) {
  const userId = user?.user_id;
  const [settings, setSettings] = useState(() => cachedAlertSettings(userId));

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    const load = () =>
      getAlertSettings(userId)
        .then(({ settings: s }) => !cancelled && setSettings(s))
        .catch(() => {}); // keep the defaults if the server can't be reached
    load();
    const onChange = () => !cancelled && setSettings(cachedAlertSettings(userId));
    window.addEventListener(ALERT_SETTINGS_CHANGED_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(ALERT_SETTINGS_CHANGED_EVENT, onChange);
    };
  }, [userId]);

  return settings;
}
