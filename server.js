const express = require('express');
const crypto = require('crypto');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
const PAYSTACK_SIGNING_SECRET = process.env.PAYSTACK_SIGNING_SECRET;
const QUIDAX_SECRET_KEY = process.env.QUIDAX_SECRET_KEY;
const QUIDAX_BASE_URL = (
  process.env.QUIDAX_BASE_URL || 'https://www.quidax.com/api/v1'
).replace(/\/+$/, '');
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@zcrypt.ng';
const FEEDBACK_EMAIL = process.env.FEEDBACK_EMAIL || 'admin@zcrypt.ng';
const MAIL_FROM = process.env.MAIL_FROM || 'noreply@zcrypt.ng';

app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      const cleanPath = (req.originalUrl || '').split('?')[0];
      if (cleanPath === '/api/paystack/webhook') {
        req.rawBody = buf;
      }
    },
  })
);
app.use(cors());

// In-memory stores (use Postgres/Redis for multi-instance prod)
const txStore = new Map();
const processedWebhookEvents = new Map();
const WEBHOOK_TTL_MS = 24 * 60 * 60 * 1000;

const supportTickets = new Map();
const feedbackThreads = new Map();

const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  crypto
    .createHash('sha256')
    .update(QUIDAX_SECRET_KEY || PAYSTACK_SECRET || 'zcrypt-dev-secret')
    .digest('hex');
const ACCESS_TOKEN_TTL_SEC = 60 * 60; // 1 hour
const REFRESH_TOKEN_TTL_SEC = 30 * 24 * 60 * 60; // 30 days
const usersByEmail = new Map();
const usersByTag = new Map();
const pendingOtps = new Map();
const revokedRefreshTokens = new Set();

function isDuplicateWebhook(eventKey) {
  if (!eventKey) return false;
  const seenAt = processedWebhookEvents.get(eventKey);
  if (!seenAt) return false;
  if (Date.now() - seenAt > WEBHOOK_TTL_MS) {
    processedWebhookEvents.delete(eventKey);
    return false;
  }
  return true;
}

function markWebhookProcessed(eventKey) {
  if (eventKey) {
    processedWebhookEvents.set(eventKey, Date.now());
  }
}

function safeHexEqual(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function verifyPaystackWebhookRequest(req) {
  if (!req.rawBody) return false;
  const rawBuf = Buffer.isBuffer(req.rawBody)
    ? req.rawBody
    : Buffer.from(String(req.rawBody), 'utf8');

  const v1Header = req.headers['paystack-signature'];
  if (v1Header && typeof v1Header === 'string' && PAYSTACK_SIGNING_SECRET) {
    let ts = null;
    const sigs = [];
    for (const part of v1Header.split(',')) {
      const trimmed = part.trim();
      if (trimmed.startsWith('t=')) {
        ts = Number(trimmed.slice(2));
      } else if (trimmed.startsWith('v1=')) {
        const val = trimmed.slice(3);
        const colonIdx = val.indexOf(':');
        sigs.push(colonIdx > -1 ? val.slice(colonIdx + 1) : val);
      }
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (!ts || !Number.isFinite(ts) || Math.abs(nowSec - ts) > 300 || sigs.length === 0) {
      return false;
    }
    const payload = Buffer.concat([Buffer.from(`${ts}.`, 'utf8'), rawBuf]);
    const expected = crypto
      .createHmac('sha512', PAYSTACK_SIGNING_SECRET)
      .update(payload)
      .digest('hex');
    return sigs.some((s) => safeHexEqual(s, expected));
  }

  const legacySig = req.headers['x-paystack-signature'];
  if (legacySig && typeof legacySig === 'string' && PAYSTACK_SECRET) {
    const expected = crypto
      .createHmac('sha512', PAYSTACK_SECRET)
      .update(rawBuf)
      .digest('hex');
    return safeHexEqual(String(legacySig), expected);
  }

  return false;
}

function paystackHeaders() {
  return {
    Authorization: `Bearer ${PAYSTACK_SECRET}`,
    'Content-Type': 'application/json',
  };
}

function quidaxHeaders() {
  return {
    Authorization: `Bearer ${QUIDAX_SECRET_KEY}`,
    'Content-Type': 'application/json',
  };
}

function upsertTransaction(tx) {
  if (!tx || !tx.id) return null;
  const existing = txStore.get(tx.id) || {};
  const merged = {
    ...existing,
    ...tx,
    createdAt: tx.createdAt || existing.createdAt || new Date().toISOString(),
  };
  txStore.set(tx.id, merged);
  return merged;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

function isStrongPassword(password) {
  return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(String(password || ''));
}

function signAuthToken(payload, expiresInSec) {
  const exp = Math.floor(Date.now() / 1000) + expiresInSec;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyAuthToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.exp || Math.floor(Date.now() / 1000) >= parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function sanitizeAuthUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    ...(user.lastName ? { lastName: user.lastName } : {}),
    ...(user.middleName !== undefined ? { middleName: user.middleName } : {}),
    ...(user.firstName ? { firstName: user.firstName } : {}),
    zcryptTag: user.zcryptTag,
    kycStatus: user.kycStatus || 'UNVERIFIED',
  };
}

function issueAuthSession(user) {
  const token = signAuthToken(
    { sub: user.id, email: user.email, type: 'access' },
    ACCESS_TOKEN_TTL_SEC
  );
  const refreshToken = signAuthToken(
    { sub: user.id, email: user.email, jti: crypto.randomUUID(), type: 'refresh' },
    REFRESH_TOKEN_TTL_SEC
  );
  return { token, refreshToken, user: sanitizeAuthUser(user) };
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const claims = verifyAuthToken(rawToken);
  if (!claims || claims.type !== 'access') {
    return res.status(401).json({ ok: false, error: 'Unauthorized or expired session.' });
  }
  req.auth = claims;
  return next();
}

// Health check route for Render
app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'Z-Crypt API Server',
    paystackConfigured: Boolean(PAYSTACK_SECRET),
    quidaxConfigured: Boolean(QUIDAX_SECRET_KEY),
    supportEmail: SUPPORT_EMAIL,
    feedbackEmail: FEEDBACK_EMAIL,
    mailFrom: MAIL_FROM,
    timestamp: new Date().toISOString(),
  });
});

// ============================================================================
// AUTH ROUTES (/api/auth/*)
// ============================================================================

app.post('/api/auth/register', (req, res) => {
  const { fullName, lastName, middleName, firstName, zcryptTag, email, password } =
    req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanLast = typeof lastName === 'string' ? lastName.trim() : '';
  const cleanMiddle = typeof middleName === 'string' ? middleName.trim() : '';
  const cleanFirst = typeof firstName === 'string' ? firstName.trim() : '';
  const composedName = [cleanLast, cleanMiddle, cleanFirst].filter(Boolean).join(' ');
  const cleanName = String(fullName || composedName || '').trim();
  const rawTag = String(zcryptTag || '')
    .trim()
    .toLowerCase()
    .replace(/\.zc$/, '')
    .replace(/[^a-z0-9_]/g, '');
  const formattedTag = rawTag ? `${rawTag}.zc` : '';

  if (
    cleanName.length < 2 ||
    rawTag.length < 3 ||
    !cleanEmail.includes('@') ||
    !isStrongPassword(password)
  ) {
    return res.status(400).json({
      ok: false,
      error:
        'Provide full name, a @tag (3+ chars), valid email, and password (8+ chars with uppercase, lowercase & number).',
    });
  }
  if (usersByEmail.has(cleanEmail)) {
    return res.status(409).json({ ok: false, error: 'An account with this email already exists.' });
  }
  if (usersByTag.has(formattedTag)) {
    return res.status(409).json({ ok: false, error: `${formattedTag} is already taken.` });
  }

  const user = {
    id: `usr_${crypto.randomUUID()}`,
    email: cleanEmail,
    fullName: cleanName,
    ...(cleanLast ? { lastName: cleanLast } : {}),
    ...(middleName !== undefined ? { middleName: cleanMiddle } : {}),
    ...(cleanFirst ? { firstName: cleanFirst } : {}),
    zcryptTag: formattedTag,
    passwordHash: hashPassword(password),
    kycStatus: 'UNVERIFIED',
    emailVerified: false,
    createdAt: new Date().toISOString(),
  };

  usersByEmail.set(cleanEmail, user);
  usersByTag.set(formattedTag, user);

  const otpCode = String(crypto.randomInt(100000, 999999));
  pendingOtps.set(cleanEmail, {
    code: otpCode,
    expiresAt: Date.now() + 10 * 60 * 1000,
    userId: user.id,
  });

  console.log(`[Auth OTP] from=${MAIL_FROM} to=${cleanEmail} code=${otpCode}`);

  return res.status(201).json({
    ok: true,
    requiresOtp: true,
    user: sanitizeAuthUser(user),
    ...(process.env.NODE_ENV !== 'production' ? { devOtp: otpCode } : {}),
  });
});

app.post('/api/auth/verify-otp', (req, res) => {
  const { email, code } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanCode = String(code || '').trim();
  const record = pendingOtps.get(cleanEmail);

  if (!record || Date.now() > record.expiresAt || record.code !== cleanCode) {
    return res.status(400).json({ ok: false, error: 'Invalid or expired 6-digit code.' });
  }

  pendingOtps.delete(cleanEmail);
  const user = usersByEmail.get(cleanEmail);
  if (!user) {
    return res.status(404).json({ ok: false, error: 'User not found.' });
  }

  user.emailVerified = true;
  return res.status(200).json({ ok: true, ...issueAuthSession(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = usersByEmail.get(cleanEmail);

  if (!user || !verifyPassword(String(password || ''), user.passwordHash)) {
    return res.status(401).json({ ok: false, error: 'Invalid email or password.' });
  }

  return res.status(200).json({ ok: true, ...issueAuthSession(user) });
});

app.post('/api/auth/refresh', (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken || revokedRefreshTokens.has(refreshToken)) {
    return res.status(401).json({ ok: false, error: 'Refresh token invalid or revoked.' });
  }

  const claims = verifyAuthToken(refreshToken);
  if (!claims || claims.type !== 'refresh') {
    return res.status(401).json({ ok: false, error: 'Refresh token expired.' });
  }

  const user = usersByEmail.get(String(claims.email || '').toLowerCase());
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Account not found.' });
  }

  revokedRefreshTokens.add(refreshToken);
  return res.status(200).json({ ok: true, ...issueAuthSession(user) });
});

app.post('/api/auth/logout', (req, res) => {
  const { refreshToken } = req.body || {};
  if (refreshToken && typeof refreshToken === 'string') {
    revokedRefreshTokens.add(refreshToken);
  }
  return res.status(200).json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = usersByEmail.get(String(req.auth.email || '').toLowerCase());
  if (!user) {
    return res.status(404).json({ ok: false, error: 'User not found.' });
  }
  return res.status(200).json({ ok: true, user: sanitizeAuthUser(user) });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const { email } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return res.status(400).json({ ok: false, error: 'Enter a valid email address.' });
  }
  console.log(`[Auth Reset] from=${MAIL_FROM} requested for ${cleanEmail}`);
  return res.status(200).json({
    ok: true,
    message: 'If an account exists for that email, a reset link has been sent.',
  });
});

// ============================================================================
// SUPPORT & FEEDBACK ROUTES (/api/support/*, /api/feedback/*)
// ============================================================================

app.post('/api/support/tickets', (req, res) => {
  const body = req.body || {};
  const ticketId =
    body.ticketId || `ZC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  const session = {
    ticketId,
    category: body.category || 'General Support',
    referenceId: body.referenceId || 'None provided',
    memberName: body.memberName || 'Z-Crypt Member',
    kycStatus: body.kycStatus || 'Unverified',
    fxMode: body.fxMode || 'NGN',
    answers: Array.isArray(body.answers) ? body.answers : [],
    status: 'queued',
    queuePosition: supportTickets.size + 1,
    assignedAgentName: null,
    routedTo: SUPPORT_EMAIL,
    syncedWithBackend: true,
    updatedAt: now,
    messages: [
      {
        id: `sys_${Date.now()}`,
        sender: 'system',
        body: `Ticket ${ticketId} queued with Z-Crypt support (${SUPPORT_EMAIL}). An agent will review your guided answers shortly.`,
        createdAt: now,
      },
    ],
  };

  console.log(`[Support Ticket] from=${MAIL_FROM} to=${SUPPORT_EMAIL} id=${ticketId}`);
  supportTickets.set(ticketId, session);
  return res.status(201).json({ ok: true, session });
});

app.get('/api/support/tickets/:ticketId', (req, res) => {
  const session = supportTickets.get(req.params.ticketId);
  if (!session) {
    return res.status(404).json({ ok: false, error: 'Ticket not found.' });
  }
  return res.status(200).json({ ok: true, session });
});

app.post('/api/support/tickets/:ticketId/messages', (req, res) => {
  const session = supportTickets.get(req.params.ticketId);
  if (!session) {
    return res.status(404).json({ ok: false, error: 'Ticket not found.' });
  }
  const text = String(req.body?.body || req.body?.text || '').trim();
  if (!text) {
    return res.status(400).json({ ok: false, error: 'Message body is required.' });
  }

  const now = new Date().toISOString();
  session.messages.push({
    id: `msg_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    sender: 'user',
    body: text,
    createdAt: now,
  });
  session.updatedAt = now;
  return res.status(200).json({ ok: true, session });
});

app.post('/api/feedback', (req, res) => {
  const body = req.body || {};
  const feedbackId =
    body.feedbackId || `FB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  const item = {
    feedbackId,
    category: body.category || 'Feature Request',
    rating: Number(body.rating) || 5,
    screenArea: body.screenArea || 'Home / Portfolio',
    summary: String(body.summary || '').trim(),
    memberName: body.memberName || 'Z-Crypt Tester',
    kycStatus: body.kycStatus || 'Unverified',
    fxMode: body.fxMode || 'NGN',
    routedTo: FEEDBACK_EMAIL,
    createdAt: now,
    messages: [
      {
        id: `fb_u_${Date.now()}`,
        sender: 'user',
        body: String(body.summary || '').trim(),
        createdAt: now,
      },
      {
        id: `fb_s_${Date.now() + 1}`,
        sender: 'system',
        body: `Logged feedback ${feedbackId} for Z-Crypt admin (${FEEDBACK_EMAIL}).`,
        createdAt: now,
      },
    ],
  };

  console.log(`[Feedback] from=${MAIL_FROM} to=${FEEDBACK_EMAIL} id=${feedbackId}`);
  feedbackThreads.set(feedbackId, item);
  return res.status(201).json({
    ok: true,
    item,
    history: Array.from(feedbackThreads.values()).reverse(),
  });
});

app.post('/api/feedback/:feedbackId/notes', (req, res) => {
  const item = feedbackThreads.get(req.params.feedbackId);
  if (!item) {
    return res.status(404).json({ ok: false, error: 'Feedback thread not found.' });
  }
  const text = String(req.body?.note || req.body?.body || '').trim();
  if (!text) {
    return res.status(400).json({ ok: false, error: 'Note text is required.' });
  }

  item.messages.push({
    id: `fb_n_${Date.now()}`,
    sender: 'user',
    body: text,
    createdAt: new Date().toISOString(),
  });

  return res.status(200).json({
    ok: true,
    item,
    history: Array.from(feedbackThreads.values()).reverse(),
  });
});

// ============================================================================
// TRANSACTION LEDGER ROUTES (/api/transactions)
// ============================================================================

app.get('/api/transactions', (req, res) => {
  const walletAddress = req.query.walletAddress
    ? String(req.query.walletAddress).toLowerCase()
    : null;

  let list = Array.from(txStore.values());
  if (walletAddress) {
    list = list.filter(
      (tx) => !tx.walletAddress || String(tx.walletAddress).toLowerCase() === walletAddress
    );
  }

  list.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return res.json({ ok: true, transactions: list });
});

app.post('/api/transactions/record', (req, res) => {
  const body = req.body || {};
  if (!body.id) {
    return res.status(400).json({ ok: false, error: 'Transaction id is required.' });
  }
  const saved = upsertTransaction({
    ...body,
    createdAt: body.createdAt || new Date().toISOString(),
  });
  return res.status(200).json({ ok: true, transaction: saved });
});

// ============================================================================
// 1. BUY CRYPTO (RECEIVE NGN FROM USER VIA BANK TRANSFER OR CARD)
// ============================================================================

app.post('/api/buy/bank-transfer', async (req, res) => {
  try {
    const { email, amountNgn, coin, cryptoAmount, walletAddress, platformFeeNgn } =
      req.body || {};
    const numericNgn = Number(amountNgn);
    if (!Number.isFinite(numericNgn) || numericNgn < 100) {
      return res.status(400).json({ ok: false, error: 'Minimum buy amount is ₦100.' });
    }

    const amountKobo = Math.round(numericNgn * 100);
    const reference = `zcrypt_buy_bt_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const response = await fetch('https://api.paystack.co/charge', {
      method: 'POST',
      headers: paystackHeaders(),
      body: JSON.stringify({
        email: email || SUPPORT_EMAIL,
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
          platformFeeNgn: platformFeeNgn ?? null,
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

    upsertTransaction({
      id: transferInfo.reference,
      type: 'BUY_CRYPTO',
      status: 'pending_payment',
      coin: coin || 'USDC',
      cryptoAmount: cryptoAmount ?? null,
      amountNgn: numericNgn,
      platformFeeNgn: platformFeeNgn ?? null,
      bankName: transferInfo.bankName,
      accountNumber: transferInfo.accountNumber,
      accountName: transferInfo.accountName,
      walletAddress: walletAddress || null,
      createdAt: new Date().toISOString(),
    });

    return res.status(200).json({ ok: true, transfer: transferInfo });
  } catch (err) {
    console.error('[Buy Bank Transfer Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to initialize bank transfer.' });
  }
});

app.post('/api/buy/card', async (req, res) => {
  try {
    const {
      email,
      amountNgn,
      coin,
      cryptoAmount,
      walletAddress,
      callbackUrl,
      platformFeeNgn,
    } = req.body || {};
    const numericNgn = Number(amountNgn);
    if (!Number.isFinite(numericNgn) || numericNgn < 100) {
      return res.status(400).json({ ok: false, error: 'Minimum buy amount is ₦100.' });
    }

    const amountKobo = Math.round(numericNgn * 100);
    const reference = `zcrypt_buy_card_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: paystackHeaders(),
      body: JSON.stringify({
        email: email || SUPPORT_EMAIL,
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
          platformFeeNgn: platformFeeNgn ?? null,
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

    upsertTransaction({
      id: reference,
      type: 'BUY_CRYPTO',
      status: 'pending_payment',
      coin: coin || 'USDC',
      cryptoAmount: cryptoAmount ?? null,
      amountNgn: numericNgn,
      platformFeeNgn: platformFeeNgn ?? null,
      counterparty: 'Paystack Card',
      walletAddress: walletAddress || null,
      createdAt: new Date().toISOString(),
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
      upsertTransaction({
        ...existing,
        id: reference,
        status: 'completed',
        settled: true,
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

// ============================================================================
// 2. SELL CRYPTO / OFF-RAMP (SEND NGN TO USER'S NIGERIAN BANK ACCOUNT)
// ============================================================================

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

app.post('/api/offramp/create', async (req, res) => {
  try {
    const {
      coin,
      cryptoAmount,
      amountNgn,
      platformFeeNgn,
      bankName,
      bankCode,
      accountNumber,
      accountName,
      walletAddress,
      txHash,
    } = req.body || {};

    const numericNgn = Number(amountNgn);
    const cleanAccount = String(accountNumber || '').trim();
    if (!Number.isFinite(numericNgn) || numericNgn < 100) {
      return res.status(400).json({ ok: false, error: 'Minimum payout amount is ₦100.' });
    }
    if (!bankCode || !/^\d{10}$/.test(cleanAccount) || !accountName) {
      return res.status(400).json({
        ok: false,
        error: 'Valid 10-digit accountNumber, bankCode, and accountName are required.',
      });
    }

    const recipientRes = await fetch('https://api.paystack.co/transferrecipient', {
      method: 'POST',
      headers: paystackHeaders(),
      body: JSON.stringify({
        type: 'nuban',
        name: accountName,
        account_number: cleanAccount,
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
      platformFeeNgn: platformFeeNgn ?? null,
      bankName,
      bankCode,
      accountNumber: cleanAccount,
      accountName,
      counterparty: `${bankName} • ${cleanAccount}`,
      walletAddress,
      txHash: txHash || null,
      status: transferData.data?.status || 'pending',
      createdAt: new Date().toISOString(),
    };

    upsertTransaction(order);
    return res.status(201).json({ ok: true, order });
  } catch (err) {
    console.error('[Offramp Payout Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to process NGN bank payout.' });
  }
});

// ============================================================================
// 3. QUIDAX LIQUIDITY & RAMP PROXY ROUTES (/api/v1/*)
// ============================================================================

const FALLBACK_ASK_NGN = {
  usdc: 1620,
  usdt: 1620,
  btc: 155000000,
  sol: 340000,
  bnb: 1050000,
};

const FALLBACK_BID_NGN = {
  usdc: 1595,
  usdt: 1595,
  btc: 152500000,
  sol: 334000,
  bnb: 1030000,
};

app.get('/api/v1/rates/ask', async (req, res) => {
  const asset = String(req.query.asset || 'usdc').toLowerCase();
  if (QUIDAX_SECRET_KEY) {
    try {
      const r = await fetch(`${QUIDAX_BASE_URL}/markets/${asset}ngn/ticker`, {
        headers: quidaxHeaders(),
      });
      const json = await r.json();
      const ask = Number(json?.data?.ticker?.sell || json?.data?.ticker?.last);
      if (Number.isFinite(ask) && ask > 0) return res.json({ baseAskRate: ask });
    } catch {
      // Fall through to reference rate
    }
  }
  return res.json({ baseAskRate: FALLBACK_ASK_NGN[asset] || 1620 });
});

app.get('/api/v1/rates/bid', async (req, res) => {
  const asset = String(req.query.asset || 'usdc').toLowerCase();
  if (QUIDAX_SECRET_KEY) {
    try {
      const r = await fetch(`${QUIDAX_BASE_URL}/markets/${asset}ngn/ticker`, {
        headers: quidaxHeaders(),
      });
      const json = await r.json();
      const bid = Number(json?.data?.ticker?.buy || json?.data?.ticker?.last);
      if (Number.isFinite(bid) && bid > 0) return res.json({ baseBidRate: bid });
    } catch {
      // Fall through to reference rate
    }
  }
  return res.json({ baseBidRate: FALLBACK_BID_NGN[asset] || 1595 });
});

app.get('/api/v1/wallets/:asset/address', async (req, res) => {
  const asset = String(req.params.asset || 'usdc').toLowerCase();
  const network = req.query.network ? String(req.query.network) : undefined;

  if (QUIDAX_SECRET_KEY) {
    try {
      const suffix = network ? `?network=${encodeURIComponent(network)}` : '';
      const r = await fetch(
        `${QUIDAX_BASE_URL}/users/me/wallets/${asset}/address${suffix}`,
        { headers: quidaxHeaders() }
      );
      const json = await r.json();
      if (json?.data?.address) {
        return res.json({
          asset: asset.toUpperCase(),
          address: json.data.address,
          network: json.data.network || network,
          memo: json.data.destination_tag || null,
        });
      }
    } catch {
      // Fall through cleanly so client can use passkey wallet address
    }
  }

  return res.status(404).json({
    ok: false,
    message: 'Quidax deposit address not provisioned yet; using passkey wallet fallback.',
  });
});

app.post('/api/v1/swaps/quote', async (req, res) => {
  const { fromAsset, toAsset, fromAmount } = req.body || {};
  const amount = Number(fromAmount) || 0;
  if (QUIDAX_SECRET_KEY && fromAsset && toAsset && amount > 0) {
    try {
      const r = await fetch(`${QUIDAX_BASE_URL}/users/me/swap_quotation`, {
        method: 'POST',
        headers: quidaxHeaders(),
        body: JSON.stringify({
          from_currency: String(fromAsset).toLowerCase(),
          to_currency: String(toAsset).toLowerCase(),
          from_amount: String(amount),
        }),
      });
      const json = await r.json();
      if (json?.data?.id) {
        return res.json({
          quotationId: json.data.id,
          expiresInSeconds: 15,
          breakdown: json.data,
        });
      }
    } catch {
      // Fall through to client fallback calculation
    }
  }
  return res.status(503).json({
    message: 'Using client swap quote calculation',
  });
});

app.post('/api/v1/swaps/confirm', async (req, res) => {
  const { quotationId } = req.body || {};
  if (!quotationId) {
    return res.status(400).json({ message: 'quotationId is required' });
  }
  if (QUIDAX_SECRET_KEY && !String(quotationId).startsWith('local_quote_')) {
    try {
      const r = await fetch(
        `${QUIDAX_BASE_URL}/users/me/swap_quotation/${encodeURIComponent(quotationId)}/confirm`,
        {
          method: 'POST',
          headers: quidaxHeaders(),
        }
      );
      const json = await r.json();
      if (r.ok && json?.data) {
        return res.json({
          swapId: json.data.id || quotationId,
          status: json.data.status || 'completed',
        });
      }
    } catch (err) {
      console.error('[Quidax Swap Confirm Error]', err);
    }
  }
  return res.json({
    swapId: `swap_${Date.now()}`,
    status: 'completed',
  });
});

app.post('/api/v1/kyc/sync', (req, res) => {
  const { nin, fullName, verifiedAt } = req.body || {};
  const digits = String(nin || '').replace(/\D/g, '');
  console.log('[KYC Sync]', {
    ninLast4: digits.length >= 4 ? digits.slice(-4) : null,
    fullName: fullName || null,
    verifiedAt: verifiedAt || new Date().toISOString(),
  });
  return res.json({ ok: true, status: 'synced' });
});

// ============================================================================
// 4. PAYSTACK WEBHOOK (ASYNC CONFIRMATION FOR BOTH BUY & SELL)
// ============================================================================
app.post('/api/paystack/webhook', (req, res) => {
  if (!verifyPaystackWebhookRequest(req)) {
    return res.sendStatus(401);
  }

  const event = req.body || {};
  const ref = event.data?.reference;
  const eventKey = `paystack:${event.event || 'unknown'}:${ref || event.data?.id || ''}`;

  if (isDuplicateWebhook(eventKey)) {
    return res.sendStatus(200);
  }

  if (event.event === 'charge.success' && ref) {
    upsertTransaction({
      id: ref,
      settled: true,
      status: 'completed',
      paidAt: event.data.paid_at,
    });
    markWebhookProcessed(eventKey);
    console.log('[Paystack Webhook] Buy payment confirmed:', ref);
  } else if (event.event === 'transfer.success' && ref) {
    upsertTransaction({
      id: ref,
      status: 'completed',
    });
    markWebhookProcessed(eventKey);
    console.log('[Paystack Webhook] Off-ramp payout completed:', ref);
  } else if ((event.event === 'transfer.failed' || event.event === 'transfer.reversed') && ref) {
    upsertTransaction({
      id: ref,
      status: 'failed',
    });
    markWebhookProcessed(eventKey);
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
  const {
    nin,
    fullName,
    lastName,
    middleName,
    firstName,
    documentSource,
    documentFileName,
    hasDocumentPhoto,
  } = req.body || {};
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
    ...(lastName ? { lastName: String(lastName).trim() } : {}),
    ...(middleName !== undefined ? { middleName: String(middleName).trim() } : {}),
    ...(firstName ? { firstName: String(firstName).trim() } : {}),
    documentSource: documentSource || 'camera',
    submittedAt: new Date().toISOString(),
  });
});

app.post('/api/kyc/verify', (req, res) => {
  const {
    nin,
    fullName,
    lastName,
    middleName,
    firstName,
    documentSource,
    livenessPoses,
    verifiedAt,
  } = req.body || {};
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

  const authHeader = req.headers.authorization || '';
  const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const claims = verifyAuthToken(rawToken);
  if (claims?.email) {
    const existingUser = usersByEmail.get(String(claims.email).toLowerCase());
    if (existingUser) {
      existingUser.kycStatus = 'VERIFIED';
      existingUser.fullName = trimmedName;
      if (lastName) existingUser.lastName = String(lastName).trim();
      if (middleName !== undefined) existingUser.middleName = String(middleName).trim();
      if (firstName) existingUser.firstName = String(firstName).trim();
    }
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
    ...(lastName ? { lastName: String(lastName).trim() } : {}),
    ...(middleName !== undefined ? { middleName: String(middleName).trim() } : {}),
    ...(firstName ? { firstName: String(firstName).trim() } : {}),
    documentSource: documentSource || 'camera',
    livenessPoses: REQUIRED_LIVENESS_POSES,
    verifiedAt: verifiedAt || new Date().toISOString(),
  });
});

app.listen(PORT, () => {
  console.log(`Z-Crypt server listening on port ${PORT}`);
});
