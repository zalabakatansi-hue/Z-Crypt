const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com';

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
  createdAt: string;
}

export async function fetchTransactions(walletAddress?: string | null): Promise<ZCryptTransaction[]> {
  try {
    const query = walletAddress
      ? `?walletAddress=${encodeURIComponent(walletAddress)}`
      : '';
    const res = await fetch(`${API_BASE}/api/transactions${query}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.transactions) ? data.transactions : [];
  } catch {
    return [];
  }
}

export async function recordTransaction(
  payload: Partial<ZCryptTransaction>
): Promise<ZCryptTransaction | null> {
  try {
    const res = await fetch(`${API_BASE}/api/transactions/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.transaction || null;
  } catch {
    return null;
  }
}
