import * as SecureStore from 'expo-secure-store';

const SUPPORT_QUEUE_STORAGE_KEY = 'zcrypt_support_tickets_v1';
const SUPPORT_API_BASE = (process.env.EXPO_PUBLIC_SUPPORT_API_URL || '').replace(/\/+$/, '');

export type SupportTicketStatus = 'queued' | 'assigned' | 'resolved';

export interface SupportAnswerItem {
  questionId: string;
  question: string;
  answer: string;
}

export interface SupportLiveMessage {
  id: string;
  sender: 'user' | 'agent' | 'system';
  senderName?: string;
  body: string;
  createdAt: string;
}

export interface SupportTicketSession {
  ticketId: string;
  category: string;
  referenceId: string;
  memberName: string;
  kycStatus: string;
  fxMode: string;
  answers: SupportAnswerItem[];
  status: SupportTicketStatus;
  queuePosition?: number;
  assignedAgentName?: string;
  messages: SupportLiveMessage[];
  createdAt: string;
  updatedAt: string;
  syncedWithBackend: boolean;
}

export interface CreateSupportTicketPayload {
  ticketId: string;
  category: string;
  referenceId: string;
  memberName: string;
  kycStatus: string;
  fxMode: string;
  answers: SupportAnswerItem[];
}

async function readStoredTickets(): Promise<SupportTicketSession[]> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const raw = await SecureStore.getItemAsync(SUPPORT_QUEUE_STORAGE_KEY);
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

async function writeStoredTickets(tickets: SupportTicketSession[]): Promise<void> {
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(
        SUPPORT_QUEUE_STORAGE_KEY,
        JSON.stringify(tickets.slice(0, 15))
      );
    }
  } catch {
    // Ignore storage write error
  }
}

export async function getActiveSupportSession(): Promise<SupportTicketSession | null> {
  const all = await readStoredTickets();
  return all.find((t) => t.status !== 'resolved') || null;
}

export async function upsertLocalSupportSession(
  session: SupportTicketSession
): Promise<void> {
  const all = await readStoredTickets();
  const idx = all.findIndex((t) => t.ticketId === session.ticketId);
  if (idx >= 0) {
    all[idx] = session;
  } else {
    all.unshift(session);
  }
  await writeStoredTickets(all);
}

export async function submitSupportTicket(
  payload: CreateSupportTicketPayload
): Promise<SupportTicketSession> {
  const nowIso = new Date().toISOString();

  const fallbackSession: SupportTicketSession = {
    ...payload,
    status: 'queued',
    queuePosition: 1,
    messages: [
      {
        id: `sys-${Date.now()}`,
        sender: 'system',
        body: `Ticket ${payload.ticketId} added to the Z-Crypt live support queue. Your triage summary has been attached for the next available agent.`,
        createdAt: nowIso,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    syncedWithBackend: false,
  };

  if (!SUPPORT_API_BASE) {
    await upsertLocalSupportSession(fallbackSession);
    return fallbackSession;
  }

  try {
    const res = await fetch(`${SUPPORT_API_BASE}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Support API error: ${res.status}`);
    }

    const data = await res.json();
    const liveSession: SupportTicketSession = {
      ...fallbackSession,
      status: data?.status || 'queued',
      queuePosition: typeof data?.queuePosition === 'number' ? data.queuePosition : 1,
      assignedAgentName: data?.assignedAgentName || undefined,
      messages: Array.isArray(data?.messages) && data.messages.length > 0
        ? data.messages
        : fallbackSession.messages,
      updatedAt: data?.updatedAt || nowIso,
      syncedWithBackend: true,
    };

    await upsertLocalSupportSession(liveSession);
    return liveSession;
  } catch {
    await upsertLocalSupportSession(fallbackSession);
    return fallbackSession;
  }
}

export async function fetchSupportTicketUpdates(
  current: SupportTicketSession
): Promise<SupportTicketSession> {
  if (!SUPPORT_API_BASE) {
    return current;
  }

  try {
    const res = await fetch(
      `${SUPPORT_API_BASE}/tickets/${encodeURIComponent(current.ticketId)}`
    );
    if (!res.ok) return current;

    const data = await res.json();
    const updated: SupportTicketSession = {
      ...current,
      status: data?.status || current.status,
      queuePosition:
        typeof data?.queuePosition === 'number'
          ? data.queuePosition
          : current.queuePosition,
      assignedAgentName: data?.assignedAgentName ?? current.assignedAgentName,
      messages: Array.isArray(data?.messages) ? data.messages : current.messages,
      updatedAt: data?.updatedAt || new Date().toISOString(),
      syncedWithBackend: true,
    };

    await upsertLocalSupportSession(updated);
    return updated;
  } catch {
    return current;
  }
}

export async function sendSupportLiveReply(
  current: SupportTicketSession,
  text: string
): Promise<SupportTicketSession> {
  const trimmed = text.trim();
  if (!trimmed) return current;

  const nowIso = new Date().toISOString();
  const optimisticMsg: SupportLiveMessage = {
    id: `usr-${Date.now()}`,
    sender: 'user',
    senderName: current.memberName,
    body: trimmed,
    createdAt: nowIso,
  };

  const localUpdated: SupportTicketSession = {
    ...current,
    messages: [...current.messages, optimisticMsg],
    updatedAt: nowIso,
  };

  await upsertLocalSupportSession(localUpdated);

  if (!SUPPORT_API_BASE) {
    return localUpdated;
  }

  try {
    const res = await fetch(
      `${SUPPORT_API_BASE}/tickets/${encodeURIComponent(current.ticketId)}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: 'user',
          senderName: current.memberName,
          body: trimmed,
        }),
      }
    );

    if (!res.ok) return localUpdated;
    const data = await res.json();

    const synced: SupportTicketSession = {
      ...localUpdated,
      status: data?.status || localUpdated.status,
      assignedAgentName: data?.assignedAgentName ?? localUpdated.assignedAgentName,
      messages: Array.isArray(data?.messages) ? data.messages : localUpdated.messages,
      updatedAt: data?.updatedAt || nowIso,
      syncedWithBackend: true,
    };

    await upsertLocalSupportSession(synced);
    return synced;
  } catch {
    return localUpdated;
  }
}
