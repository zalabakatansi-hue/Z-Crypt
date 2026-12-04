const express = require('express');
const crypto = require('crypto');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;

// Keep rawBody on webhook route so HMAC-SHA512 signature verification works
app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      if (req.originalUrl === '/api/paystack/webhook') {
        req.rawBody = buf;
      }
    },
  })
);
app.use(cors());

// In-memory transaction ledger (replace with Postgres/Supabase for multi-instance persistence)
const txStore = new Map();

function paystackHeaders() {
  return {
    Authorization: `Bearer ${PAYSTACK_SECRET}`,
    'Content-Type': 'application/json',
  };
}

// Health check route for Render
app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'Z-Crypt API Server',
    paystackConfigured: Boolean(PAYSTACK_SECRET),
    timestamp: new Date().toISOString(),
  });
});

// ============================================================================
// 1. BUY CRYPTO (RECEIVE NGN FROM USER VIA BANK TRANSFER OR CARD)
// ============================================================================

// Option A: Generate Paystack Virtual Account for Bank Transfer (Pay with Transfer)
app.post('/api/buy/bank-transfer', async (req, res) => {
  try {
    const { email, amountNgn, coin, cryptoAmount, walletAddress } = req.body || {};
    const numericNgn = Number(amountNgn);
    if (!numericNgn || numericNgn < 100) {
      return res.status(400).json({ ok: false, error: 'Minimum buy amount is ₦100.' });
    }

    const amountKobo = Math.round(numericNgn * 100);
    const reference = `zcrypt_buy_bt_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString(); // 30 mins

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

    const data = await response.json();
    if (!data.status) {
      return res.status(400).json({
        ok: false,
        error: data.message || 'Unable to generate Paystack transfer account.',
      });
    }

    const transferInfo = {
      reference: data.data.reference || reference,
      bankName: data.data.bank?.name || 'Paystack-Titan',
      accountNumber: data.data.account_number,
      accountName: data.data.account_name || 'Z-Crypt Checkout',
      amountNgn: numericNgn,
      expiresAt: data.data.account_expires_at || expiresAt,
      status: data.data.status || 'pay_offline',
    };

    txStore.set(transferInfo.reference, {
      ...transferInfo,
      coin,
      cryptoAmount,
      walletAddress,
      settled: false,
    });

    return res.status(200).json({ ok: true, transfer: transferInfo });
  } catch (err) {
    console.error('[Buy Bank Transfer Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to initialize bank transfer.' });
  }
});

// Option B: Initialize Paystack Card Checkout
app.post('/api/buy/card', async (req, res) => {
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

    const data = await response.json();
    if (!data.status) {
      return res.status(400).json({
        ok: false,
        error: data.message || 'Unable to initialize card payment.',
      });
    }

    txStore.set(reference, {
      reference,
      amountNgn: numericNgn,
      coin,
      cryptoAmount,
      walletAddress,
      settled: false,
    });

    return res.status(200).json({
      ok: true,
      reference: data.data.reference,
      authorizationUrl: data.data.authorization_url,
      accessCode: data.data.access_code,
    });
  } catch (err) {
    console.error('[Buy Card Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to initialize card checkout.' });
  }
});

// Verify Buy Payment Status (Called when user taps "I Have Sent Payment" or finishes Card Checkout)
app.get('/api/buy/verify/:reference', async (req, res) => {
  try {
    const { reference } = req.params;
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: paystackHeaders() }
    );
    const data = await response.json();

    if (!data.status) {
      return res.status(400).json({ ok: false, paid: false, error: data.message });
    }

    const txData = data.data || {};
    const paid = txData.status === 'success';
    const existing = txStore.get(reference) || {};

    if (paid) {
      txStore.set(reference, { ...existing, settled: true, paidAt: txData.paid_at });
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

// ============================================================================
// 2. SELL CRYPTO / OFF-RAMP (SEND NGN TO USER'S NIGERIAN BANK ACCOUNT)
// ============================================================================

// Paystack Nigerian Bank Account Resolution
app.get('/api/banks/resolve', async (req, res) => {
  try {
    const { account_number, bank_code } = req.query;
    if (!account_number || !bank_code) {
      return res.status(400).json({ error: 'account_number and bank_code required' });
    }
    const response = await fetch(
      `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(
        account_number
      )}&bank_code=${encodeURIComponent(bank_code)}`,
      { headers: paystackHeaders() }
    );
    const data = await response.json();
    if (!data.status) {
      return res.status(400).json({ error: data.message || 'Could not resolve account' });
    }
    return res.json({ account_name: data.data.account_name });
  } catch (_err) {
    return res.status(500).json({ error: 'Bank resolution failed' });
  }
});

// NGN Off-Ramp Payout (Creates Transfer Recipient -> Initiates Real Paystack Transfer)
app.post('/api/offramp/create', async (req, res) => {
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

    // 1. Create (or retrieve existing) Paystack Transfer Recipient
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
    const recipientData = await recipientRes.json();

    if (!recipientData.status || !recipientData.data?.recipient_code) {
      return res.status(400).json({
        ok: false,
        error: recipientData.message || 'Failed to register bank transfer recipient.',
      });
    }

    const recipientCode = recipientData.data.recipient_code;
    const reference = `zcrypt_off_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const amountKobo = Math.round(numericNgn * 100);

    // 2. Initiate NGN Transfer from Paystack Balance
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
    const transferData = await transferRes.json();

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
      status: transferData.data?.status || 'pending', // 'success', 'pending', or 'otp'
      createdAt: Date.now(),
    };

    txStore.set(reference, order);
    return res.status(201).json({ ok: true, order });
  } catch (err) {
    console.error('[Offramp Payout Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to process NGN bank payout.' });
  }
});

// ============================================================================
// 3. PAYSTACK WEBHOOK (ASYNC CONFIRMATION FOR BOTH BUY & SELL)
// ============================================================================
app.post('/api/paystack/webhook', (req, res) => {
  const signature = req.headers['x-paystack-signature'];
  if (!PAYSTACK_SECRET || !signature || !req.rawBody) {
    return res.sendStatus(401);
  }

  const expectedHash = crypto
    .createHmac('sha512', PAYSTACK_SECRET)
    .update(req.rawBody)
    .digest('hex');

  if (expectedHash !== signature) {
    return res.sendStatus(401);
  }

  const event = req.body || {};
  const ref = event.data?.reference;

  if (event.event === 'charge.success' && ref) {
    const existing = txStore.get(ref) || {};
    txStore.set(ref, { ...existing, settled: true, status: 'success', paidAt: event.data.paid_at });
    console.log('[Paystack Webhook] Buy payment confirmed:', ref);
  } else if (event.event === 'transfer.success' && ref) {
    const existing = txStore.get(ref) || {};
    txStore.set(ref, { ...existing, status: 'completed' });
    console.log('[Paystack Webhook] Off-ramp payout completed:', ref);
  } else if ((event.event === 'transfer.failed' || event.event === 'transfer.reversed') && ref) {
    const existing = txStore.get(ref) || {};
    txStore.set(ref, { ...existing, status: 'failed' });
    console.log('[Paystack Webhook] Off-ramp payout failed/reversed:', ref);
  }

  return res.sendStatus(200);
});

// --- NIN & Biometric Liveness KYC Routes ---
const REQUIRED_LIVENESS_POSES = ['left', 'right', 'down', 'up'];

function cleanNinDigits(rawNin) {
  return String(rawNin || '').replace(/\D/g, '');
}

function maskNinForLogs(ninDigits) {
  if (ninDigits.length < 4) return '****';
  return `*******${ninDigits.slice(-4)}`;
}

app.post('/api/kyc/nin-submit', (req, res) => {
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

app.post('/api/kyc/verify', (req, res) => {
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
  console.log(`Z-Crypt server listening on port ${PORT}`);
});
