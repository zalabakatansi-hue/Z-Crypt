import * as SecureStore from 'expo-secure-store';

const API_BASE = (
  process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com'
).replace(/\/+$/, '');
const LOCAL_TX_KEY = 'zcrypt_local_transactions_v1';

export interface ZCryptTransaction {
  id: string;
  type: 'BUY_CRYPTO' | 'SELL_CRYPTO' | 'SEND' | 'SWAP' | string;
  status: 'pending_payment' | 'processing' | 'completed' | string;
  coin: string;
  network?: string | null;
  cryptoAmount?: number | null;
  amountNgn?: number | null;
  usdValue?: number | null;
  platformFeeNgn?: number | null;
  platformFeeUsd?: number | null;
  platformFeeAmount?: number | null;
  quidaxOrderId?: string | null;
  quidaxQuoteId?: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  accountName?: string | null;
  counterparty?: string | null;
  txHash?: string | null;
  walletAddress?: string | null;
  createdAt: string;
}

export interface BankTransferDetails {
  reference: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  amountNgn: number;
  expiresAt: string;
  status: string;
  quidaxOrderId?: string;
}

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 120);
    throw new Error(
      `Server returned non-JSON (HTTP ${res.status}): ${preview || 'Empty HTML response'}`
    );
  }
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

export async function fetchTransactions(
  walletAddress?: string | null
): Promise<ZCryptTransaction[]> {
  const local = await readLocalTransactions();

  try {
    const query = walletAddress
      ? `?walletAddress=${encodeURIComponent(walletAddress)}`
      : '';
    const res = await fetch(`${API_BASE}/api/transactions${query}`);
    if (!res.ok) return local;
    const data = await parseJsonSafe(res);
    const remote = Array.isArray(data.transactions) ? data.transactions : [];
    const merged = mergeTransactions(remote, local);

    await SecureStore.setItemAsync(
      LOCAL_TX_KEY,
      JSON.stringify(merged.slice(0, 50))
    ).catch(() => {});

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
    network: payload.network ?? null,
    cryptoAmount: payload.cryptoAmount ?? null,
    amountNgn: payload.amountNgn ?? null,
    usdValue: payload.usdValue ?? null,
    platformFeeNgn: payload.platformFeeNgn ?? null,
    platformFeeUsd: payload.platformFeeUsd ?? null,
    platformFeeAmount: payload.platformFeeAmount ?? null,
    quidaxOrderId: payload.quidaxOrderId ?? null,
    quidaxQuoteId: payload.quidaxQuoteId ?? null,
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
    const data = await parseJsonSafe(res);
    const saved = data.transaction
      ? { ...fallbackTx, ...data.transaction }
      : fallbackTx;
    await writeLocalTransaction(saved);
    return saved;
  } catch {
    return fallbackTx;
  }
}

export async function recordSwapTransaction(params: {
  fromCoin: string;
  toCoin: string;
  netToAmount: number;
  swapFeeToAmount?: number | null;
  quidaxQuoteId?: string | null;
  walletAddress?: string | null;
  status?: string;
}): Promise<ZCryptTransaction | null> {
  return recordTransaction({
    type: 'SWAP',
    status: params.status || 'completed',
    coin: `${params.fromCoin}→${params.toCoin}`,
    cryptoAmount: params.netToAmount,
    platformFeeAmount: params.swapFeeToAmount ?? null,
    quidaxQuoteId: params.quidaxQuoteId ?? null,
    walletAddress: params.walletAddress ?? null,
  });
}

export async function recordSendTransaction(params: {
  coin: string;
  network?: string | null;
  netAmount: number;
  feeAmount?: number | null;
  feeUsd?: number | null;
  recipientAddress: string;
  txHash?: string | null;
  walletAddress?: string | null;
  status?: string;
}): Promise<ZCryptTransaction | null> {
  return recordTransaction({
    type: 'SEND',
    status: params.status || 'completed',
    coin: params.coin,
    network: params.network ?? null,
    cryptoAmount: params.netAmount,
    platformFeeAmount: params.feeAmount ?? null,
    platformFeeUsd: params.feeUsd ?? null,
    counterparty: params.recipientAddress,
    txHash: params.txHash ?? null,
    walletAddress: params.walletAddress ?? null,
  });
}

// --- BUY CRYPTO (BANK TRANSFER & CARD) ---

export async function startBankTransferBuy(params: {
  email?: string;
  amountNgn: number;
  coin: string;
  cryptoAmount: number;
  usdValue?: number | null;
  platformFeeNgn?: number | null;
  walletAddress?: string | null;
}): Promise<BankTransferDetails> {
  const res = await fetch(`${API_BASE}/api/buy/bank-transfer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok || !data?.transfer) {
    throw new Error(
      data?.error || 'Failed to generate Nigerian bank transfer details.'
    );
  }

  const transfer: BankTransferDetails = data.transfer;
  await recordTransaction({
    id: transfer.reference,
    type: 'BUY_CRYPTO',
    status: 'pending_payment',
    coin: params.coin,
    cryptoAmount: params.cryptoAmount,
    amountNgn: params.amountNgn,
    usdValue: params.usdValue ?? null,
    platformFeeNgn: params.platformFeeNgn ?? null,
    quidaxOrderId: transfer.quidaxOrderId ?? null,
    bankName: transfer.bankName,
    accountNumber: transfer.accountNumber,
    accountName: transfer.accountName,
    walletAddress: params.walletAddress ?? null,
  });

  return transfer;
}

export async function startCardBuyCheckout(params: {
  email?: string;
  amountNgn: number;
  coin: string;
  cryptoAmount: number;
  usdValue?: number | null;
  platformFeeNgn?: number | null;
  walletAddress?: string | null;
}): Promise<{ reference: string; authorizationUrl: string }> {
  const res = await fetch(`${API_BASE}/api/buy/card`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok || !data?.authorizationUrl) {
    throw new Error(data?.error || 'Failed to start card payment.');
  }

  await recordTransaction({
    id: data.reference,
    type: 'BUY_CRYPTO',
    status: 'pending_payment',
    coin: params.coin,
    cryptoAmount: params.cryptoAmount,
    amountNgn: params.amountNgn,
    usdValue: params.usdValue ?? null,
    platformFeeNgn: params.platformFeeNgn ?? null,
    counterparty: 'Paystack Card',
    walletAddress: params.walletAddress ?? null,
  });

  return {
    reference: data.reference,
    authorizationUrl: data.authorizationUrl,
  };
}

export async function confirmBuyPayment(params: {
  reference: string;
  coin: string;
  cryptoAmount: number;
  amountNgn: number;
  usdValue?: number | null;
  platformFeeNgn?: number | null;
  walletAddress?: string | null;
}): Promise<{ paid: boolean; status: string; gatewayResponse?: string }> {
  const res = await fetch(
    `${API_BASE}/api/buy/verify/${encodeURIComponent(params.reference)}`
  );
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data?.error || 'Could not verify payment status.');
  }

  if (data.paid) {
    await recordTransaction({
      id: params.reference,
      type: 'BUY_CRYPTO',
      status: 'completed',
      coin: params.coin,
      cryptoAmount: params.cryptoAmount,
      amountNgn: params.amountNgn,
      usdValue: params.usdValue ?? null,
      platformFeeNgn: params.platformFeeNgn ?? null,
      walletAddress: params.walletAddress ?? null,
    });
  }

  return {
    paid: Boolean(data.paid),
    status: data.status || 'pending',
    gatewayResponse: data.gatewayResponse,
  };
}

// --- SELL / OFF-RAMP (RESOLVE BANK & RELEASE NGN) ---

export async function resolveNigerianBankAccount(
  accountNumber: string,
  bankCode: string
): Promise<string> {
  const url = `${API_BASE}/api/banks/resolve?account_number=${encodeURIComponent(
    accountNumber
  )}&bank_code=${encodeURIComponent(bankCode)}`;
  const res = await fetch(url);
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.account_name) {
    throw new Error(data?.error || 'Could not resolve bank account name.');
  }
  return data.account_name;
}

export async function releaseOfframpNgnPayout(params: {
  coin: string;
  cryptoAmount: number;
  amountNgn: number;
  usdValue?: number | null;
  platformFeeNgn?: number | null;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  walletAddress?: string | null;
  txHash?: string | null;
}): Promise<ZCryptTransaction> {
  const res = await fetch(`${API_BASE}/api/offramp/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok || !data?.order) {
    throw new Error(data?.error || 'Failed to initiate NGN payout.');
  }

  const order = data.order;
  const txStatus =
    order.status === 'success' || order.status === 'completed'
      ? 'completed'
      : 'processing';

  const saved = await recordTransaction({
    id: order.id,
    type: 'SELL_CRYPTO',
    status: txStatus,
    coin: params.coin,
    cryptoAmount: params.cryptoAmount,
    amountNgn: params.amountNgn,
    usdValue: params.usdValue ?? null,
    platformFeeNgn: params.platformFeeNgn ?? null,
    quidaxOrderId: order.quidaxOrderId ?? order.id ?? null,
    bankName: params.bankName,
    accountNumber: params.accountNumber,
    accountName: params.accountName,
    counterparty: `${params.bankName} • ${params.accountNumber}`,
    txHash: params.txHash ?? null,
    walletAddress: params.walletAddress ?? null,
    createdAt:
      typeof order.createdAt === 'string'
        ? order.createdAt
        : new Date().toISOString(),
  });

  return (
    saved || {
      id: order.id,
      type: 'SELL_CRYPTO',
      status: txStatus,
      coin: params.coin,
      cryptoAmount: params.cryptoAmount,
      amountNgn: params.amountNgn,
      platformFeeNgn: params.platformFeeNgn ?? null,
      bankName: params.bankName,
      accountNumber: params.accountNumber,
      accountName: params.accountName,
      walletAddress: params.walletAddress ?? null,
      createdAt: new Date().toISOString(),
    }
  );
}
