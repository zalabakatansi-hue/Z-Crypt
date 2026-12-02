import * as SecureStore from 'expo-secure-store';

export interface StatusAlertItem {
  id: string;
  title: string;
  message: string;
  createdAt: number;
  seen?: boolean;
}

const ALERTS_KEY = 'zcrypt_status_alerts_v1';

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

export async function pushStatusAlert(title: string, message: string): Promise<void> {
  try {
    const existing = await getStatusAlerts();
    const next: StatusAlertItem[] = [
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title,
        message,
        createdAt: Date.now(),
        seen: false,
      },
      ...existing,
    ].slice(0, 20);
    await SecureStore.setItemAsync(ALERTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors
  }
}

export async function markAlertSeen(alertId: string): Promise<void> {
  try {
    const existing = await getStatusAlerts();
    const updated = existing.map((item) =>
      item.id === alertId ? { ...item, seen: true } : item
    );
    await SecureStore.setItemAsync(ALERTS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage write errors
  }
}

export async function dismissAlert(alertId: string): Promise<void> {
  try {
    const existing = await getStatusAlerts();
    const filtered = existing.filter((item) => item.id !== alertId);
    await SecureStore.setItemAsync(ALERTS_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore storage write errors
  }
}
