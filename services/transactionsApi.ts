import * as SecureStore from 'expo-secure-store';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com';
const LOCAL_TX_KEY = 'zcrypt_local_transactions_v1';

export interface ZCryptTransaction {
  id: string;
  type: 'BUY_CRYPTO' | 'SELL_CRYPTO' | 'SEND' | 'SWAP' | string;
  status: 'pending_payment' | 'processing' | 'completed' | string;
  coin: string;
  cryptoAmount?: number | null;
  amountNgn?: number | null;
  usdValue?: number | null;
  bankName?: string | null;
  accountNumber?: string | null;
  accountName?: string | null;
  counterparty?: string | null;
  txHash?: string | null;
  walletAddress?: string | null;
  createdAt: string;
}

async function readLocalTransactions(): Promise<ZCryptTransaction[]> {
  try {
    const raw = await SecureStore.getItemAsync(LOCAL_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalTransaction(tx: ZCryptTransaction): Promise<void> {
  try {
    const current = await readLocalTransactions();
    const deduped = current.filter((item) => item.id !== tx.id);
    const next = [tx, ...deduped].slice(0, 50);
    await SecureStore.setItemAsync(LOCAL_TX_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors
  }
}

function mergeTransactions(
  remote: ZCryptTransaction[],
  local: ZCryptTransaction[]
): ZCryptTransaction[] {
  const byId = new Map<string, ZCryptTransaction>();
  for (const item of [...local, ...remote]) {
    if (!item?.id) continue;
    const prev = byId.get(item.id);
    byId.set(item.id, prev ? { ...prev, ...item } : item);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function fetchTransactions(walletAddress?: string | null): Promise<ZCryptTransaction[]> {
  const local = await readLocalTransactions();

  try {
    const query = walletAddress
      ? `?walletAddress=${encodeURIComponent(walletAddress)}`
      : '';
    const res = await fetch(`${API_BASE}/api/transactions${query}`);
    if (!res.ok) return local;
    const data = await res.json();
    const remote = Array.isArray(data.transactions) ? data.transactions : [];
    const merged = mergeTransactions(remote, local);

    // Keep local cache synced with merged entries
    await SecureStore.setItemAsync(LOCAL_TX_KEY, JSON.stringify(merged.slice(0, 50))).catch(
      () => {}
    );

    return merged;
  } catch {
    return local;
  }
}

export async function recordTransaction(
  payload: Partial<ZCryptTransaction>
): Promise<ZCryptTransaction | null> {
  const fallbackTx: ZCryptTransaction = {
    id:
      payload.id ||
      `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: payload.type || 'BUY_CRYPTO',
    status: payload.status || 'pending_payment',
    coin: payload.coin || 'USDC',
    cryptoAmount: payload.cryptoAmount ?? null,
    amountNgn: payload.amountNgn ?? null,
    usdValue: payload.usdValue ?? null,
    bankName: payload.bankName ?? null,
    accountNumber: payload.accountNumber ?? null,
    accountName: payload.accountName ?? null,
    counterparty: payload.counterparty ?? null,
    txHash: payload.txHash ?? null,
    walletAddress: payload.walletAddress ?? null,
    createdAt: payload.createdAt || new Date().toISOString(),
  };

  await writeLocalTransaction(fallbackTx);

  try {
    const res = await fetch(`${API_BASE}/api/transactions/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fallbackTx),
    });
    if (!res.ok) return fallbackTx;
    const data = await res.json();
    const saved = data.transaction
      ? { ...fallbackTx, ...data.transaction }
      : fallbackTx;
    await writeLocalTransaction(saved);
    return saved;
  } catch {
    return fallbackTx;
  }
}
