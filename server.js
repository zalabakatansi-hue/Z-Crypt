// Add to your Express server on Render (requires PAYSTACK_SECRET_KEY in Render Environment Variables)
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
