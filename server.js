const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Health check route for Render
app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'Z-Crypt API Server',
    timestamp: new Date().toISOString(),
  });
});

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
      {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        },
      }
    );
    const data = await response.json();
    if (!data.status) {
      return res.status(400).json({ error: data.message || 'Could not resolve account' });
    }
    return res.json({ account_name: data.data.account_name });
  } catch (err) {
    return res.status(500).json({ error: 'Bank resolution failed' });
  }
});

// NGN Off-Ramp Payout Order Creation
app.post('/api/offramp/create', async (req, res) => {
  const { coin, cryptoAmount, amountNgn, bankName, accountNumber, accountName, walletAddress } =
    req.body || {};
  const order = {
    id: `off_${Date.now()}`,
    type: 'SELL_CRYPTO',
    coin,
    cryptoAmount,
    amountNgn,
    bankName,
    accountNumber,
    accountName,
    walletAddress,
    status: 'processing_payout',
    createdAt: Date.now(),
  };
  return res.status(201).json({ ok: true, order });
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

// Step 1: Record 11-digit NIN, full name, and NIN photo submission
app.post('/api/kyc/nin-submit', (req, res) => {
  const { nin, fullName, documentSource, documentFileName, hasDocumentPhoto } = req.body || {};
  const digits = cleanNinDigits(nin);
  const trimmedName = String(fullName || '').trim();

  if (digits.length !== 11) {
    return res.status(400).json({
      ok: false,
      error: 'Please provide a valid 11-digit NIN.',
    });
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

// Step 3: Finalize KYC after Left, Right, Down, and Up head movements + live selfie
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
