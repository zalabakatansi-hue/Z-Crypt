import * as SecureStore from 'expo-secure-store';

const FEEDBACK_STORAGE_KEY = 'zcrypt_user_feedback_v1';
const FEEDBACK_API_BASE = (
  process.env.EXPO_PUBLIC_FEEDBACK_API_URL ||
  process.env.EXPO_PUBLIC_SUPPORT_API_URL ||
  ''
).replace(/\/+$/, '');

export type FeedbackCategory =
  | 'Bug Report'
  | 'Feature Request'
  | 'UI / UX Polish'
  | 'Speed & Reliability';

export interface FeedbackThreadMessage {
  id: string;
  sender: 'user' | 'team' | 'system';
  body: string;
  createdAt: string;
}

export interface FeedbackSubmissionItem {
  feedbackId: string;
  category: FeedbackCategory;
  rating: number;
  screenArea: string;
  summary: string;
  memberName: string;
  kycStatus: string;
  fxMode: string;
  messages: FeedbackThreadMessage[];
  createdAt: string;
  syncedWithBackend: boolean;
}

export interface CreateFeedbackPayload {
  feedbackId: string;
  category: FeedbackCategory;
  rating: number;
  screenArea: string;
  summary: string;
  memberName: string;
  kycStatus: string;
  fxMode: string;
}

async function readStoredFeedback(): Promise<FeedbackSubmissionItem[]> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const raw = await SecureStore.getItemAsync(FEEDBACK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {
    // Ignore storage read error
  }
  return [];
}

async function writeStoredFeedback(items: FeedbackSubmissionItem[]): Promise<void> {
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(
        FEEDBACK_STORAGE_KEY,
        JSON.stringify(items.slice(0, 20))
      );
    }
  } catch {
    // Ignore storage write error
  }
}

export async function getFeedbackHistory(): Promise<FeedbackSubmissionItem[]> {
  return readStoredFeedback();
}

export async function submitUserFeedback(
  payload: CreateFeedbackPayload
): Promise<FeedbackSubmissionItem> {
  const nowIso = new Date().toISOString();

  const localItem: FeedbackSubmissionItem = {
    ...payload,
    messages: [
      {
        id: `usr-${Date.now()}`,
        sender: 'user',
        body: payload.summary,
        createdAt: nowIso,
      },
      {
        id: `sys-${Date.now() + 1}`,
        sender: 'system',
        body: `Feedback ${payload.feedbackId} logged (${payload.rating}/5 ★ • ${payload.category}). Thank you for helping refine Z-Crypt!`,
        createdAt: nowIso,
      },
    ],
    createdAt: nowIso,
    syncedWithBackend: false,
  };

  const existing = await readStoredFeedback();

  if (!FEEDBACK_API_BASE) {
    await writeStoredFeedback([localItem, ...existing]);
    return localItem;
  }

  try {
    const res = await fetch(`${FEEDBACK_API_BASE}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Feedback API error: ${res.status}`);
    }

    const data = await res.json();
    const syncedItem: FeedbackSubmissionItem = {
      ...localItem,
      messages:
        Array.isArray(data?.messages) && data.messages.length > 0
          ? data.messages
          : localItem.messages,
      syncedWithBackend: true,
    };

    await writeStoredFeedback([syncedItem, ...existing]);
    return syncedItem;
  } catch {
    await writeStoredFeedback([localItem, ...existing]);
    return localItem;
  }
}

export async function appendFeedbackNote(
  feedbackId: string,
  noteText: string
): Promise<FeedbackSubmissionItem[]> {
  const trimmed = noteText.trim();
  const all = await readStoredFeedback();
  if (!trimmed) return all;

  const nowIso = new Date().toISOString();
  const updatedList = all.map((item) => {
    if (item.feedbackId !== feedbackId) return item;
    return {
      ...item,
      messages: [
        ...item.messages,
        {
          id: `usr-${Date.now()}`,
          sender: 'user' as const,
          body: trimmed,
          createdAt: nowIso,
        },
      ],
    };
  });

  await writeStoredFeedback(updatedList);

  if (FEEDBACK_API_BASE) {
    fetch(`${FEEDBACK_API_BASE}/feedback/${encodeURIComponent(feedbackId)}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: trimmed }),
    }).catch(() => {});
  }

  return updatedList;
}
