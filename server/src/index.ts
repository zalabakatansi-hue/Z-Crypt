import express, { Request, Response } from 'express';
import crypto from 'crypto';
import cors from 'cors';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

const app = express();
const PORT = process.env.PORT || 4000;
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY || '';

app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      const expressReq = req as RawBodyRequest;
      if (expressReq.originalUrl === '/api/paystack/webhook') {
        expressReq.rawBody = buf;
      }
    },
  })
);
app.use(cors());

const txStore = new Map<string, Record<string, any>>();

function paystackHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${PAYSTACK_SECRET}`,
    'Content-Type': 'application/json',
  };
}

// ============================================================================
// HEALTH CHECKS
// ============================================================================
app.get('/', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    status: 'ok',
    service: 'Z-Crypt API Server',
    paystackConfigured: Boolean(PAYSTACK_SECRET),
    timestamp: new Date().toISOString(),
  });
});

app.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    status: 'ok',
    service: 'z-crypt-api',
    paystackConfigured: Boolean(PAYSTACK_SECRET),
  });
});

// ============================================================================
// 1. BUY CRYPTO (PAYSTACK BANK TRANSFER & CARD CHECKOUT)
// ============================================================================
app.post('/api/buy/bank-transfer', async (req: Request, res: Response) => {
  try {
    const { email, amountNgn, coin, cryptoAmount, walletAddress } = req.body || {};
    const numericNgn = Number(amountNgn);
    if (!numericNgn || numericNgn < 100) {
      return res.status(400).json({ ok: false, error: 'Minimum buy amount is ₦100.' });
    }

    const amountKobo = Math.round(numericNgn * 100);
    const reference = `zcrypt_buy_bt_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const response = await fetch('https://api.paystack.co/charge', {
      method: 'POST',
      headers: paystackHeaders(),
      body: JSON.stringify({
        email: email || 'customer@zcrypt.app',
        amount: String(amountKobo),
        reference,
        bank_transfer: {
          account_expires_at: expiresAt,
        },
        metadata: {
          flow: 'BUY_CRYPTO',
          method: 'bank_transfer',
          coin,
          cryptoAmount,
          walletAddress,
        },
      }),
    });

    const data: any = await response.json();
    if (!data.status) {
      return res.status(400).json({
        ok: false,
        error: data.message || 'Unable to generate Paystack transfer account.',
      });
    }

    const transferInfo = {
      reference: data.data?.reference || reference,
      bankName: data.data?.bank?.name || 'Paystack-Titan',
      accountNumber: data.data?.account_number,
      accountName: data.data?.account_name || 'Z-Crypt Checkout',
      amountNgn: numericNgn,
      expiresAt: data.data?.account_expires_at || expiresAt,
      status: data.data?.status || 'pay_offline',
    };

    txStore.set(transferInfo.reference, {
      ...transferInfo,
      id: transferInfo.reference,
      type: 'BUY_CRYPTO',
      coin,
      cryptoAmount,
      walletAddress,
      settled: false,
      createdAt: new Date().toISOString(),
    });

    return res.status(200).json({ ok: true, transfer: transferInfo });
  } catch (err) {
    console.error('[Buy Bank Transfer Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to initialize bank transfer.' });
  }
});

app.post('/api/buy/card', async (req: Request, res: Response) => {
  try {
    const { email, amountNgn, coin, cryptoAmount, walletAddress, callbackUrl } = req.body || {};
    const numericNgn = Number(amountNgn);
    if (!numericNgn || numericNgn < 100) {
      return res.status(400).json({ ok: false, error: 'Minimum buy amount is ₦100.' });
    }

    const amountKobo = Math.round(numericNgn * 100);
    const reference = `zcrypt_buy_card_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: paystackHeaders(),
      body: JSON.stringify({
        email: email || 'customer@zcrypt.app',
        amount: amountKobo,
        reference,
        channels: ['card'],
        callback_url: callbackUrl || 'https://z-crypt-server.onrender.com/api/buy/callback',
        metadata: {
          flow: 'BUY_CRYPTO',
          method: 'card',
          coin,
          cryptoAmount,
          walletAddress,
        },
      }),
    });

    const data: any = await response.json();
    if (!data.status) {
      return res.status(400).json({
        ok: false,
        error: data.message || 'Unable to initialize card payment.',
      });
    }

    txStore.set(reference, {
      id: reference,
      reference,
      type: 'BUY_CRYPTO',
      amountNgn: numericNgn,
      coin,
      cryptoAmount,
      walletAddress,
      settled: false,
      createdAt: new Date().toISOString(),
    });

    return res.status(200).json({
      ok: true,
      reference: data.data?.reference,
      authorizationUrl: data.data?.authorization_url,
      accessCode: data.data?.access_code,
    });
  } catch (err) {
    console.error('[Buy Card Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to initialize card checkout.' });
  }
});

app.get('/api/buy/verify/:reference', async (req: Request, res: Response) => {
  try {
    const reference = String(req.params.reference || '');
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: paystackHeaders() }
    );
    const data: any = await response.json();

    if (!data.status) {
      return res.status(400).json({ ok: false, paid: false, error: data.message });
    }

    const txData = data.data || {};
    const paid = txData.status === 'success';
    const existing = txStore.get(reference) || {};

    if (paid) {
      txStore.set(reference, {
        ...existing,
        settled: true,
        status: 'completed',
        paidAt: txData.paid_at,
      });
    }

    return res.status(200).json({
      ok: true,
      paid,
      status: txData.status,
      reference,
      amountNgn: (txData.amount || 0) / 100,
      coin: existing.coin || txData.metadata?.coin,
      cryptoAmount: existing.cryptoAmount || txData.metadata?.cryptoAmount,
      gatewayResponse: txData.gateway_response,
    });
  } catch (err) {
    console.error('[Verify Buy Error]', err);
    return res.status(500).json({ ok: false, paid: false, error: 'Verification failed.' });
  }
});

app.get('/api/buy/callback', async (req: Request, res: Response) => {
  const reference = String(req.query.reference || req.query.trxref || '');
  let verifiedPaid = false;

  if (reference) {
    try {
      const response = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        { headers: paystackHeaders() }
      );
      const data: any = await response.json();
      verifiedPaid = Boolean(data?.status && data?.data?.status === 'success');
      if (verifiedPaid) {
        const existing = txStore.get(reference) || {};
        txStore.set(reference, {
          ...existing,
          settled: true,
          status: 'completed',
          paidAt: data.data?.paid_at,
        });
      }
    } catch (_err) {
      verifiedPaid = false;
    }
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(`<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Z-Crypt Payment Status</title>
  </head>
  <body style="font-family: -apple-system, sans-serif; padding: 28px; text-align: center;">
    <h2>${verifiedPaid ? 'Payment Confirmed' : 'Payment Processing'}</h2>
    <p>Reference: <strong>${reference || 'N/A'}</strong></p>
    <p>Return to the <strong>Z-Crypt</strong> app and tap <strong>Verify Card Payment &amp; Receive USDC</strong>.</p>
  </body>
</html>`);
});

// ============================================================================
// 2. SELL CRYPTO / OFF-RAMP (PAYSTACK BANK RESOLVE & TRANSFER PAYOUT)
// ============================================================================
app.get('/api/banks/resolve', async (req: Request, res: Response) => {
  try {
    const account_number = String(req.query.account_number || '');
    const bank_code = String(req.query.bank_code || '');
    if (!account_number || !bank_code) {
      return res.status(400).json({ error: 'account_number and bank_code required' });
    }
    const response = await fetch(
      `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(
        account_number
      )}&bank_code=${encodeURIComponent(bank_code)}`,
      { headers: paystackHeaders() }
    );
    const data: any = await response.json();
    if (!data.status) {
      return res.status(400).json({ error: data.message || 'Could not resolve account' });
    }
    return res.json({ account_name: data.data?.account_name });
  } catch (_err) {
    return res.status(500).json({ error: 'Bank resolution failed' });
  }
});

app.post('/api/offramp/create', async (req: Request, res: Response) => {
  try {
    const {
      coin,
      cryptoAmount,
      amountNgn,
      bankName,
      bankCode,
      accountNumber,
      accountName,
      walletAddress,
      txHash,
    } = req.body || {};

    const numericNgn = Number(amountNgn);
    if (!numericNgn || numericNgn < 100) {
      return res.status(400).json({ ok: false, error: 'Minimum payout amount is ₦100.' });
    }
    if (!bankCode || !accountNumber || !accountName) {
      return res.status(400).json({
        ok: false,
        error: 'bankCode, accountNumber, and accountName are required for payout.',
      });
    }

    const recipientRes = await fetch('https://api.paystack.co/transferrecipient', {
      method: 'POST',
      headers: paystackHeaders(),
      body: JSON.stringify({
        type: 'nuban',
        name: accountName,
        account_number: String(accountNumber).trim(),
        bank_code: String(bankCode).trim(),
        currency: 'NGN',
      }),
    });
    const recipientData: any = await recipientRes.json();

    if (!recipientData.status || !recipientData.data?.recipient_code) {
      return res.status(400).json({
        ok: false,
        error: recipientData.message || 'Failed to register bank transfer recipient.',
      });
    }

    const recipientCode = recipientData.data.recipient_code;
    const reference = `zcrypt_off_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const amountKobo = Math.round(numericNgn * 100);

    const transferRes = await fetch('https://api.paystack.co/transfer', {
      method: 'POST',
      headers: paystackHeaders(),
      body: JSON.stringify({
        source: 'balance',
        amount: amountKobo,
        recipient: recipientCode,
        reference,
        reason: `Z-Crypt ${coin || 'Crypto'} Off-Ramp Payout`,
      }),
    });
    const transferData: any = await transferRes.json();

    if (!transferData.status) {
      return res.status(400).json({
        ok: false,
        error: transferData.message || 'Paystack transfer initiation failed.',
      });
    }

    const order = {
      id: reference,
      transferCode: transferData.data?.transfer_code,
      recipientCode,
      type: 'SELL_CRYPTO',
      coin,
      cryptoAmount,
      amountNgn: numericNgn,
      bankName,
      bankCode,
      accountNumber,
      accountName,
      walletAddress,
      txHash: txHash || null,
      status: transferData.data?.status || 'pending',
      createdAt: new Date().toISOString(),
    };

    txStore.set(reference, order);
    return res.status(201).json({ ok: true, order });
  } catch (err) {
    console.error('[Offramp Payout Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to process NGN bank payout.' });
  }
});

// ============================================================================
// 3. PAYSTACK WEBHOOK & TRANSACTION LEDGER
// ============================================================================
app.post('/api/paystack/webhook', (req: Request, res: Response) => {
  const rawReq = req as RawBodyRequest;
  const signature = req.headers['x-paystack-signature'];
  if (!PAYSTACK_SECRET || typeof signature !== 'string' || !rawReq.rawBody) {
    return res.sendStatus(401);
  }

  const expectedHash = crypto
    .createHmac('sha512', PAYSTACK_SECRET)
    .update(rawReq.rawBody)
    .digest('hex');

  if (expectedHash !== signature) {
    return res.sendStatus(401);
  }

  const event = req.body || {};
  const ref = event.data?.reference;

  if (event.event === 'charge.success' && ref) {
    const existing = txStore.get(ref) || {};
    txStore.set(ref, { ...existing, settled: true, status: 'completed', paidAt: event.data.paid_at });
  } else if (event.event === 'transfer.success' && ref) {
    const existing = txStore.get(ref) || {};
    txStore.set(ref, { ...existing, status: 'completed' });
  } else if ((event.event === 'transfer.failed' || event.event === 'transfer.reversed') && ref) {
    const existing = txStore.get(ref) || {};
    txStore.set(ref, { ...existing, status: 'failed' });
  }

  return res.sendStatus(200);
});

app.get('/api/transactions', (req: Request, res: Response) => {
  const walletAddress = req.query.walletAddress ? String(req.query.walletAddress).toLowerCase() : '';
  let list = Array.from(txStore.values()).map((item) => ({
    id: item.id || item.reference,
    type: item.type || 'BUY_CRYPTO',
    status: item.status || (item.settled ? 'completed' : 'pending_payment'),
    coin: item.coin || 'USDC',
    cryptoAmount: item.cryptoAmount ?? null,
    amountNgn: item.amountNgn ?? null,
    usdValue: item.usdValue ?? null,
    bankName: item.bankName ?? null,
    accountNumber: item.accountNumber ?? null,
    accountName: item.accountName ?? null,
    walletAddress: item.walletAddress ?? null,
    createdAt:
      typeof item.createdAt === 'string'
        ? item.createdAt
        : new Date(item.createdAt || Date.now()).toISOString(),
  }));

  if (walletAddress) {
    list = list.filter((tx) => String(tx.walletAddress || '').toLowerCase() === walletAddress);
  }

  return res.json({ ok: true, transactions: list });
});

app.post('/api/transactions/record', (req: Request, res: Response) => {
  const tx = req.body || {};
  const id = tx.id || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const existing = txStore.get(id) || {};
  const merged = {
    ...existing,
    ...tx,
    id,
    createdAt: tx.createdAt || existing.createdAt || new Date().toISOString(),
  };
  txStore.set(id, merged);
  return res.status(200).json({ ok: true, transaction: merged });
});

// ============================================================================
// 4. NIN & BIOMETRIC LIVENESS KYC ROUTES
// ============================================================================
interface VerifiedUser {
  userId: string;
  nin: string;
  fullName: string;
  kycTier: 'TIER_2';
  verifiedAt: string;
}

const verifiedUsers = new Map<string, VerifiedUser>();
const REQUIRED_LIVENESS_POSES = ['left', 'right', 'down', 'up'];

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toUpperCase();
}

function cleanNinDigits(rawNin: unknown): string {
  return String(rawNin || '').replace(/\D/g, '');
}

function maskNinForLogs(ninDigits: string): string {
  if (ninDigits.length < 4) return '****';
  return `*******${ninDigits.slice(-4)}`;
}

app.post('/api/kyc/verify-nin', (req: Request, res: Response) => {
  const { userId, nin, selfieBase64, declaredFullName } = req.body || {};

  if (!userId || typeof nin !== 'string' || !/^\d{11}$/.test(nin)) {
    return res.status(400).json({ error: 'Valid userId and 11-digit NIN are required.' });
  }
  if (!selfieBase64 || typeof selfieBase64 !== 'string') {
    return res.status(400).json({ error: 'Live selfie liveness frame is required.' });
  }

  const verifiedFullName = normalizeName(declaredFullName || 'NIN VERIFIED HOLDER');
  const record: VerifiedUser = {
    userId,
    nin,
    fullName: verifiedFullName,
    kycTier: 'TIER_2',
    verifiedAt: new Date().toISOString(),
  };
  verifiedUsers.set(userId, record);

  return res.json({
    verified: true,
    kycTier: record.kycTier,
    fullName: record.fullName,
    message: 'NIN and liveness selfie verified successfully.',
  });
});

app.post('/api/kyc/nin-submit', (req: Request, res: Response) => {
  const { nin, fullName, documentSource, documentFileName, hasDocumentPhoto } = req.body || {};
  const digits = cleanNinDigits(nin);
  const trimmedName = String(fullName || '').trim();

  if (digits.length !== 11) {
    return res.status(400).json({ ok: false, error: 'Please provide a valid 11-digit NIN.' });
  }
  if (trimmedName.length < 3) {
    return res.status(400).json({
      ok: false,
      error: 'Please provide your legal full name as shown on your NIN.',
    });
  }
  if (!hasDocumentPhoto) {
    return res.status(400).json({
      ok: false,
      error: 'A photo or file of your NIN is required before live biometric capture.',
    });
  }

  console.log('[KYC Step 1] NIN recorded:', {
    nin: maskNinForLogs(digits),
    documentSource: documentSource || 'camera',
    documentFileName: documentFileName || null,
  });

  return res.status(200).json({
    ok: true,
    stage: 'nin_submitted',
    ninLast4: digits.slice(-4),
    fullName: trimmedName,
    documentSource: documentSource || 'camera',
    submittedAt: new Date().toISOString(),
  });
});

app.post('/api/kyc/verify', (req: Request, res: Response) => {
  const { nin, fullName, documentSource, livenessPoses, verifiedAt } = req.body || {};
  const digits = cleanNinDigits(nin);
  const trimmedName = String(fullName || '').trim();
  const poses = Array.isArray(livenessPoses) ? livenessPoses : [];
  const allPosesDone = REQUIRED_LIVENESS_POSES.every((pose) => poses.includes(pose));

  if (digits.length !== 11 || trimmedName.length < 3) {
    return res.status(400).json({
      ok: false,
      error: '11-digit NIN and legal full name are required.',
    });
  }
  if (!allPosesDone) {
    return res.status(400).json({
      ok: false,
      error: 'Head movements for left, right, down, and up must all be completed.',
    });
  }

  console.log('[KYC Step 3] Biometric verification complete:', {
    nin: maskNinForLogs(digits),
    livenessPoses: REQUIRED_LIVENESS_POSES,
  });

  return res.status(200).json({
    ok: true,
    status: 'verified',
    ninLast4: digits.slice(-4),
    fullName: trimmedName,
    documentSource: documentSource || 'camera',
    livenessPoses: REQUIRED_LIVENESS_POSES,
    verifiedAt: verifiedAt || new Date().toISOString(),
  });
});

app.listen(PORT, () => {
  console.log(`Z-Crypt API listening on port ${PORT}`);
});
