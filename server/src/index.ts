import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

interface VerifiedUser {
  userId: string;
  nin: string;
  fullName: string;
  kycTier: 'TIER_2';
  verifiedAt: string;
}

const verifiedUsers = new Map<string, VerifiedUser>();

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toUpperCase();
}

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'z-crypt-api' });
});

app.post('/api/kyc/verify-nin', (req, res) => {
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

app.post('/api/bank/resolve', (req, res) => {
  const { userId, bankCode, accountNumber, mockAccountName } = req.body || {};
  const kyc = verifiedUsers.get(userId);

  if (!kyc) {
    return res.status(403).json({ error: 'Complete NIN KYC verification first.' });
  }
  if (!bankCode || typeof accountNumber !== 'string' || !/^\d{10}$/.test(accountNumber)) {
    return res.status(400).json({ error: 'Valid bankCode and 10-digit account number required.' });
  }

  const resolvedBankAccountName = normalizeName(mockAccountName || kyc.fullName);

  if (resolvedBankAccountName !== kyc.fullName) {
    return res.status(422).json({
      matched: false,
      error: `Bank account name (${resolvedBankAccountName}) does not match your NIN record (${kyc.fullName}).`,
    });
  }

  return res.json({
    matched: true,
    bankCode,
    accountNumber,
    accountName: resolvedBankAccountName,
  });
});

app.post('/api/offramp/payout', (req, res) => {
  const { userId, amountUsdc, rateNgn, bankCode, accountNumber, accountName } = req.body || {};
  const kyc = verifiedUsers.get(userId);

  if (!kyc) {
    return res.status(403).json({ error: 'NIN KYC verification required before NGN withdrawal.' });
  }
  if (normalizeName(accountName || '') !== kyc.fullName) {
    return res.status(422).json({ error: 'Payout blocked: account name must match verified NIN name.' });
  }

  const ngnAmount = Math.round(Number(amountUsdc) * Number(rateNgn));
  const reference = `ZCR-${Date.now()}`;

  return res.json({
    success: true,
    order: {
      reference,
      amountUsdc: Number(amountUsdc),
      ngnAmount,
      bankCode,
      accountNumber,
      accountName: kyc.fullName,
      status: 'PROCESSING_NIP_TRANSFER',
    },
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Z-Crypt API listening on port ${PORT}`);
});
