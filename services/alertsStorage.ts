import * as SecureStore from 'expo-secure-store';

const ALERTS_KEY = 'zcrypt_in_app_status_alerts';

export interface StatusAlertItem {
  id: string;
  title: string;
  message: string;
  kind: 'success' | 'info';
  createdAt: string;
}

export async function getStatusAlerts(): Promise<StatusAlertItem[]> {
  try {
    const raw = await SecureStore.getItemAsync(ALERTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function pushStatusAlert(
  title: string,
  message: string,
  kind: 'success' | 'info' = 'success'
): Promise<StatusAlertItem[]> {
  const existing = await getStatusAlerts();
  const next: StatusAlertItem[] = [
    {
      id: `ZCR-ALT-${Date.now()}`,
      title,
      message,
      kind,
      createdAt: new Date().toISOString(),
    },
    ...existing,
  ].slice(0, 20);

  await SecureStore.setItemAsync(ALERTS_KEY, JSON.stringify(next));
  return next;
}
