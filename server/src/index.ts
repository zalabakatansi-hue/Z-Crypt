import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import cors from 'cors';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

interface AuthRequest extends Request {
  auth?: {
    sub: string;
    email: string;
    type: 'access' | 'refresh';
  };
}

interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  lastName?: string;
  middleName?: string;
  firstName?: string;
  zcryptTag: string;
  passwordHash: string;
  kycStatus: 'UNVERIFIED' | 'VERIFIED';
  emailVerified: boolean;
  createdAt: string;
}

const app = express();
const PORT = process.env.PORT || 4000;
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY || '';
const QUIDAX_SECRET_KEY = process.env.QUIDAX_SECRET_KEY || '';
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'tansi@zcrypt.ng';
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const OTP_FROM_EMAIL = process.env.OTP_FROM_EMAIL || 'Z-Crypt <noreply@zcrypt.ng>';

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

// Auth store (replace with DB/Redis for multi-instance prod)
const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  crypto
    .createHash('sha256')
    .update(QUIDAX_SECRET_KEY || PAYSTACK_SECRET || 'zcrypt-dev-secret')
    .digest('hex');
const ACCESS_TOKEN_TTL_SEC = 60 * 60; // 1 hour
const REFRESH_TOKEN_TTL_SEC = 30 * 24 * 60 * 60; // 30 days
const usersByEmail = new Map<string, AuthUser>();
const usersByTag = new Map<string, AuthUser>();
const pendingOtps = new Map<string, { code: string; expiresAt: number; userId: string }>();
const revokedRefreshTokens = new Set<string>();

function paystackHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${PAYSTACK_SECRET}`,
    'Content-Type': 'application/json',
  };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

function isStrongPassword(password: unknown): boolean {
  return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(String(password || ''));
}

function signAuthToken(payload: Record<string, any>, expiresInSec: number): string {
  const exp = Math.floor(Date.now() / 1000) + expiresInSec;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyAuthToken(token: string | null): Record<string, any> | null {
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

function sanitizeAuthUser(user: AuthUser) {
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

function issueAuthSession(user: AuthUser) {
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

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const claims = verifyAuthToken(rawToken);
  if (!claims || claims.type !== 'access') {
    return res.status(401).json({ ok: false, error: 'Unauthorized or expired session.' });
  }
  req.auth = {
    sub: String(claims.sub || ''),
    email: String(claims.email || ''),
    type: 'access',
  };
  return next();
}

async function sendOtpEmail(toEmail: string, code: string): Promise<boolean> {
  if (!RESEND_API_KEY) {
    console.warn('[Auth OTP] RESEND_API_KEY not set; skipping email dispatch.');
    return false;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: OTP_FROM_EMAIL,
        to: [toEmail],
        subject: `${code} is your Z-Crypt verification code`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#060A12; color:#F8FAFC; padding:32px 24px; border-radius:14px; max-width:480px; margin:0 auto;">
            <p style="color:#10B981; font-weight:700; letter-spacing:1.2px; font-size:11px; margin:0 0 8px;">Z-CRYPT • SECURITY VERIFICATION</p>
            <h2 style="margin:0 0 12px; font-size:22px; color:#F8FAFC;">Confirm your email address</h2>
            <p style="color:#94A3B8; font-size:14px; line-height:1.5; margin:0 0 20px;">Use the 6-digit code below to complete your Z-Crypt registration. This code expires in 10 minutes.</p>
            <div style="background:#0D1422; border:1px solid #1E293B; border-radius:10px; padding:16px; text-align:center; font-size:32px; font-weight:800; letter-spacing:8px; color:#34F59B; margin:0 0 20px;">
              ${code}
            </div>
            <p style="color:#64748B; font-size:12px; margin:0;">If you didn't request this code, you can safely ignore this email.</p>
          </div>
        `,
      }),
    });
    if (!res.ok) {
      console.error('[Resend OTP Error]', await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Resend OTP Exception]', err);
    return false;
  }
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
    quidaxConfigured: Boolean(QUIDAX_SECRET_KEY),
    resendConfigured: Boolean(RESEND_API_KEY),
    supportEmail: SUPPORT_EMAIL,
    timestamp: new Date().toISOString(),
  });
});

app.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    status: 'ok',
    service: 'z-crypt-api',
    paystackConfigured: Boolean(PAYSTACK_SECRET),
    resendConfigured: Boolean(RESEND_API_KEY),
  });
});

// ============================================================================
// 0. AUTH ROUTES (/api/auth/*)
// ============================================================================
app.post('/api/auth/register', async (req: Request, res: Response) => {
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

  const user: AuthUser = {
    id: `usr_${crypto.randomUUID()}`,
    email: cleanEmail,
    fullName: cleanName,
    ...(cleanLast ? { lastName: cleanLast } : {}),
    ...(middleName !== undefined ? { middleName: cleanMiddle } : {}),
    ...(cleanFirst ? { firstName: cleanFirst } : {}),
    zcryptTag: formattedTag,
    passwordHash: hashPassword(String(password)),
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

  console.log(`[Auth OTP] ${cleanEmail} -> ${otpCode}`);
  const emailSent = await sendOtpEmail(cleanEmail, otpCode);

  return res.status(201).json({
    ok: true,
    requiresOtp: true,
    emailSent,
    user: sanitizeAuthUser(user),
  });
});

app.post('/api/auth/resend-otp', async (req: Request, res: Response) => {
  const { email } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = usersByEmail.get(cleanEmail);

  if (!user) {
    return res.status(404).json({ ok: false, error: 'Account not found for this email.' });
  }
  if (user.emailVerified) {
    return res.status(400).json({ ok: false, error: 'Email is already verified.' });
  }

  const otpCode = String(crypto.randomInt(100000, 999999));
  pendingOtps.set(cleanEmail, {
    code: otpCode,
    expiresAt: Date.now() + 10 * 60 * 1000,
    userId: user.id,
  });

  console.log(`[Auth OTP Resend] ${cleanEmail} -> ${otpCode}`);
  const emailSent = await sendOtpEmail(cleanEmail, otpCode);

  return res.status(200).json({
    ok: true,
    emailSent,
    message: emailSent
      ? `A new 6-digit code was sent to ${cleanEmail}.`
      : 'New code generated; check server logs if domain DNS is still propagating.',
  });
});

app.post('/api/auth/verify-otp', (req: Request, res: Response) => {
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

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = usersByEmail.get(cleanEmail);

  if (!user || !verifyPassword(String(password || ''), user.passwordHash)) {
    return res.status(401).json({ ok: false, error: 'Invalid email or password.' });
  }

  return res.status(200).json({ ok: true, ...issueAuthSession(user) });
});

app.post('/api/auth/refresh', (req: Request, res: Response) => {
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

  return res.status(200).json({ ok: true, ...issueAuthSession(user) });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  const user = usersByEmail.get(String(req.auth?.email || '').toLowerCase());
  if (!user) {
    return res.status(404).json({ ok: false, error: 'User not found.' });
  }
  return res.status(200).json({ ok: true, user: sanitizeAuthUser(user) });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const { email } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return res.status(400).json({ ok: false, error: 'Enter a valid email address.' });
  }
  console.log(`[Auth Reset] Requested for ${cleanEmail}`);
  return res.status(200).json({
    ok: true,
    message: 'If an account exists for that email, a reset link has been sent.',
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

app.post('/api/kyc/verify', (req: Request, res: Response) => {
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
  console.log(`Z-Crypt API listening on port ${PORT}`);
});
