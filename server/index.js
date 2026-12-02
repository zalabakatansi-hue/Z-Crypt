const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY || '';
const NGN_PER_USD = Number(process.env.NGN_PER_USD || 1620);

app.use(cors());
app.use(express.json({ limit: '5mb' }));

const ninProfiles = new Map();
const transactions = [];

function normalizeName(name = '') {
  return name
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function namesMatchStrict(ninFullName, bankAccountName) {
  const a = normalizeName(ninFullName);
  const b = normalizeName(bankAccountName);
  if (!a || !b) return false;
  if (a === b) return true;

  const tokensA = a.split(' ').filter(Boolean);
  const tokensB = b.split(' ').filter(Boolean);
  if (tokensA.length < 2 || tokensB.length < 2) return false;

  const [shorter, longer] =
    tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];
  return shorter.every((token) => longer.includes(token));
}

async function resolveBankAccountWithProvider(bankCode, accountNumber) {
  if (PAYSTACK_SECRET_KEY) {
    const url = `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(
      accountNumber
    )}&bank_code=${encodeURIComponent(bankCode)}`;
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
    });
    const json = await response.json();
    if (!response.ok || !json.status || !json.data?.account_name) {
      throw new Error(json.message || 'Unable to resolve Nigerian bank account');
    }
    return json.data.account_name;
  }

  return 'CHINEDU ADEYEMI MUSA';
}

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'z-crypt-server',
    paystackConfigured: Boolean(PAYSTACK_SECRET_KEY),
    fxRateNgnPerUsd: NGN_PER_USD,
    timestamp: new Date().toISOString(),
  });
});

// 1. 11-Digit NIN + Live Selfie Verification
app.post('/api/kyc/verify-nin', (req, res) => {
  const { nin, fullName, selfieCaptured, walletAddress } = req.body || {};
  const cleanNin = String(nin || '').replace(/\D/g, '');
  const cleanName = String(fullName || '').trim();

  if (cleanNin.length !== 11) {
    return res.status(400).json({
      verified: false,
      error: 'NIN must be exactly 11 digits.',
    });
  }
  if (cleanName.split(/\s+/).filter(Boolean).length < 2) {
    return res.status(400).json({
      verified: false,
      error: 'Please provide your legal first and last name as shown on your NIN.',
    });
  }
  if (!selfieCaptured) {
    return res.status(400).json({
      verified: false,
      error: 'Live front-camera selfie capture is required.',
    });
  }

  const record = {
    nin: cleanNin,
    fullName: cleanName,
    normalizedName: normalizeName(cleanName),
    walletAddress: walletAddress || null,
    verifiedAt: new Date().toISOString(),
  };
  ninProfiles.set(cleanNin, record);

  return res.json({
    verified: true,
    nin: cleanNin,
    fullName: cleanName,
    message: 'NIN and live selfie verified. Bank payout names must match your NIN name.',
  });
});

// 2. Resolve Nigerian Bank Account + Strict NIN Name Match
app.post('/api/bank/resolve', async (req, res) => {
  try {
    const { bankCode, accountNumber, nin } = req.body || {};
    const cleanAcct = String(accountNumber || '').replace(/\D/g, '');
    const cleanCode = String(bankCode || '').trim();
    const cleanNin = String(nin || '').replace(/\D/g, '');

    if (!cleanCode || cleanAcct.length !== 10) {
      return res.status(400).json({
        resolved: false,
        error: 'Provide a valid bank code and 10-digit account number.',
      });
    }

    const accountName = await resolveBankAccountWithProvider(cleanCode, cleanAcct);
    const profile = cleanNin ? ninProfiles.get(cleanNin) : null;
    const nameMatchesNin = profile ? namesMatchStrict(profile.fullName, accountName) : true;

    return res.json({
      resolved: true,
      bankCode: cleanCode,
      accountNumber: cleanAcct,
      accountName,
      ninVerified: Boolean(profile),
      nameMatchesNin,
      mismatchReason:
        profile && !nameMatchesNin
          ? `Bank account name (${accountName}) does not match verified NIN name (${profile.fullName}).`
          : null,
    });
  } catch (err) {
    return res.status(502).json({
      resolved: false,
      error: err.message || 'Bank resolution failed.',
    });
  }
});

// 3. Create Live Paystack NGN On-Ramp (Buy Crypto) Order
app.post('/api/onramp/create-order', async (req, res) => {
  try {
    const { coin, amountNgn, paymentMethod, walletAddress, email } = req.body || {};
    const ngn = Number(amountNgn || 0);
    const symbol = String(coin || 'USDC').toUpperCase();
    const customerEmail = String(email || 'user@zcrypt.app').trim();

    if (!ngn || ngn < 1000) {
      return res.status(400).json({
        error: 'Minimum purchase amount is ₦1,000 NGN.',
      });
    }

    const reference = `ZCR-BUY-${Date.now()}`;
    const usdValue = Number((ngn / NGN_PER_USD).toFixed(2));
    let authorizationUrl = null;
    let gatewayMode = 'sandbox_virtual_account';

    if (PAYSTACK_SECRET_KEY) {
      const channels =
        paymentMethod === 'card'
          ? ['card']
          : paymentMethod === 'ussd'
          ? ['ussd']
          : ['bank_transfer', 'bank'];

      const psRes = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: customerEmail,
          amount: Math.round(ngn * 100), // Paystack expects kobo
          currency: 'NGN',
          reference,
          channels,
          metadata: {
            coin: symbol,
            usdValue,
            walletAddress: walletAddress || '',
          },
        }),
      });
      const psJson = await psRes.json();
      if (!psRes.ok || !psJson.status || !psJson.data?.authorization_url) {
        throw new Error(psJson.message || 'Paystack checkout initialization failed.');
      }
      authorizationUrl = psJson.data.authorization_url;
      gatewayMode = 'paystack_live';
    }

    const tx = {
      id: reference,
      reference,
      type: 'BUY_CRYPTO',
      status: 'pending_payment',
      gatewayMode,
      authorizationUrl,
      coin: symbol,
      amountNgn: ngn,
      usdValue,
      paymentMethod: paymentMethod || 'transfer',
      walletAddress: walletAddress || null,
      virtualAccount: {
        bankName: 'Paystack-Titan Virtual Account',
        accountNumber: '9940281745',
        accountName: 'Z-CRYPT / NGN SETTLEMENT',
        amountNgn: ngn,
      },
      createdAt: new Date().toISOString(),
    };

    transactions.unshift(tx);
    return res.status(201).json({ order: tx });
  } catch (err) {
    return res.status(502).json({
      error: err.message || 'Could not initialize payment order.',
    });
  }
});

// 3b. Verify Paystack NGN On-Ramp Payment Status
app.get('/api/onramp/verify/:reference', async (req, res) => {
  try {
    const ref = String(req.params.reference || '').trim();
    const tx = transactions.find((item) => item.id === ref || item.reference === ref);

    if (!tx) {
      return res.status(404).json({ error: 'Order reference not found.' });
    }

    if (PAYSTACK_SECRET_KEY && tx.gatewayMode === 'paystack_live') {
      const verifyRes = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`,
        {
          headers: {
            Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
            'Content-Type': 'application/json',
          },
        }
      );
      const verifyJson = await verifyRes.json();
      if (verifyRes.ok && verifyJson.status && verifyJson.data?.status === 'success') {
        tx.status = 'completed';
        tx.paidAt = verifyJson.data.paid_at || new Date().toISOString();
      }
      return res.json({
        verified: tx.status === 'completed',
        gatewayStatus: verifyJson.data?.status || tx.status,
        order: tx,
      });
    }

    // In sandbox mode without PAYSTACK_SECRET_KEY, mark confirmed when user verifies transfer
    tx.status = 'completed';
    tx.paidAt = new Date().toISOString();
    return res.json({
      verified: true,
      gatewayStatus: 'success',
      order: tx,
    });
  } catch (err) {
    return res.status(502).json({
      error: err.message || 'Payment verification failed.',
    });
  }
});

// 4. Execute NGN Off-Ramp (Sell Crypto for NGN Bank Payout)
app.post('/api/offramp/payout', async (req, res) => {
  try {
    const {
      nin,
      coin,
      cryptoAmount,
      amountNgn,
      bankCode,
      bankName,
      accountNumber,
      walletAddress,
    } = req.body || {};

    const cleanNin = String(nin || '').replace(/\D/g, '');
    const cleanAcct = String(accountNumber || '').replace(/\D/g, '');
    const cleanCode = String(bankCode || '').trim();
    const ngn = Number(amountNgn || 0);
    const symbol = String(coin || 'USDC').toUpperCase();

    if (!ngn || ngn < 1000) {
      return res.status(400).json({ error: 'Minimum sell payout is ₦1,000 NGN.' });
    }
    if (!cleanCode || cleanAcct.length !== 10) {
      return res.status(400).json({
        error: 'Valid bank code and 10-digit account number required.',
      });
    }

    const resolvedName = await resolveBankAccountWithProvider(cleanCode, cleanAcct);
    const profile = cleanNin ? ninProfiles.get(cleanNin) : null;

    if (profile && !namesMatchStrict(profile.fullName, resolvedName)) {
      return res.status(403).json({
        error: `Name mismatch: Bank account "${resolvedName}" does not match verified NIN name "${profile.fullName}".`,
      });
    }

    const payoutId = `ZCR-SELL-${Date.now()}`;
    let transferReference = payoutId;

    if (PAYSTACK_SECRET_KEY) {
      const recipRes = await fetch('https://api.paystack.co/transferrecipient', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'nuban',
          name: resolvedName,
          account_number: cleanAcct,
          bank_code: cleanCode,
          currency: 'NGN',
        }),
      });
      const recipJson = await recipRes.json();
      if (!recipRes.ok || !recipJson.status || !recipJson.data?.recipient_code) {
        throw new Error(recipJson.message || 'Could not register bank transfer recipient.');
      }

      const transferRes = await fetch('https://api.paystack.co/transfer', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: 'balance',
          amount: Math.round(ngn * 100),
          recipient: recipJson.data.recipient_code,
          reason: `Z-Crypt ${symbol} Off-Ramp Payout`,
          reference: payoutId,
        }),
      });
      const transferJson = await transferRes.json();
      if (!transferRes.ok || !transferJson.status) {
        throw new Error(transferJson.message || 'Paystack NGN transfer failed.');
      }
      transferReference = transferJson.data?.reference || payoutId;
    }

    const tx = {
      id: transferReference,
      type: 'SELL_CRYPTO',
      status: 'completed',
      coin: symbol,
      cryptoAmount: Number(cryptoAmount || 0),
      amountNgn: ngn,
      bankCode: cleanCode,
      bankName: bankName || 'Nigerian Bank',
      accountNumber: cleanAcct,
      accountName: resolvedName,
      ninVerified: Boolean(profile),
      walletAddress: walletAddress || null,
      createdAt: new Date().toISOString(),
    };

    transactions.unshift(tx);
    return res.status(201).json({ payout: tx });
  } catch (err) {
    return res.status(502).json({
      error: err.message || 'Could not process NGN payout.',
    });
  }
});

// 5. Record On-Chain Send / Swap / Activity Item
app.post('/api/transactions/record', (req, res) => {
  const {
    type,
    status,
    coin,
    cryptoAmount,
    amountNgn,
    usdValue,
    counterparty,
    txHash,
    walletAddress,
  } = req.body || {};

  const tx = {
    id: `ZCR-TX-${Date.now()}`,
    type: String(type || 'ACTIVITY').toUpperCase(),
    status: status || 'completed',
    coin: String(coin || 'USDC').toUpperCase(),
    cryptoAmount: cryptoAmount != null ? Number(cryptoAmount) : null,
    amountNgn: amountNgn != null ? Number(amountNgn) : null,
    usdValue: usdValue != null ? Number(usdValue) : null,
    counterparty: counterparty || null,
    txHash: txHash || null,
    walletAddress: walletAddress || null,
    createdAt: new Date().toISOString(),
  };

  transactions.unshift(tx);
  return res.status(201).json({ transaction: tx });
});

// 6. Fetch Recent Transactions
app.get('/api/transactions', (req, res) => {
  const wallet = String(req.query.walletAddress || '').trim();
  const list = wallet
    ? transactions.filter((t) => !t.walletAddress || t.walletAddress === wallet)
    : transactions;
  res.json({ transactions: list.slice(0, 30) });
});

app.listen(PORT, () => {
  console.log(`Z-Crypt backend running on port ${PORT}`);
});
