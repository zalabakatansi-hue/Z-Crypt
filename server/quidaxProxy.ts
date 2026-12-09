import express from 'express';
import crypto from 'crypto';

const app = express();
app.use(express.json());

const QUIDAX_BASE_URL = 'https://openapi.quidax.io/exchange-open-api/api/v1';
const QUIDAX_SECRET_KEY = process.env.QUIDAX_SECRET_KEY!; // From Quidax API Management
const QUIDAX_WEBHOOK_SECRET = process.env.QUIDAX_WEBHOOK_SECRET!;

async function quidaxFetch(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`${QUIDAX_BASE_URL}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${QUIDAX_SECRET_KEY}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || 'Quidax API error');
  return data;
}

// Create 15-second Instant Swap Quote (after deducting Z-Crypt's 0.8% fee)
app.post('/api/v1/swaps/quote', async (req, res) => {
  try {
    const { fromAsset, toAsset, fromAmount } = req.body;
    const zcryptFee = Number(fromAmount) * 0.008;
    const netSwapInput = (Number(fromAmount) - zcryptFee).toString();

    const quote = await quidaxFetch('/users/me/swap_quotation', 'POST', {
      from_currency: fromAsset.toLowerCase(),
      to_currency: toAsset.toLowerCase(),
      from_amount: netSwapInput,
    });

    res.json({
      quotationId: quote.data.id,
      expiresInSeconds: 15,
      rawQuidaxQuote: quote.data,
    });
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

// Confirm Instant Swap within 15 seconds
app.post('/api/v1/swaps/confirm', async (req, res) => {
  try {
    const { quotationId } = req.body;
    const result = await quidaxFetch(
      `/users/me/swap_quotation/${quotationId}/confirm`,
      'POST'
    );
    res.json({ swapId: result.data.id, status: result.data.status });
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

// Idempotent Quidax Webhook Listener (must return HTTP 200)
const processedEventIds = new Set<string>();

app.post('/api/v1/webhooks/quidax', async (req, res) => {
  const signature = req.headers['quidax-signature'] as string;
  const computed = crypto
    .createHmac('sha256', QUIDAX_WEBHOOK_SECRET)
    .update(JSON.stringify(req.body))
    .digest('hex');

  if (!signature || signature !== computed) {
    return res.status(401).send('Invalid signature');
  }

  const eventId = req.body?.data?.id;
  if (eventId && !processedEventIds.has(eventId)) {
    processedEventIds.add(eventId);
    // Re-query Quidax endpoint to verify final status before crediting user ledger
    // e.g. await quidaxFetch(`/users/me/deposits/${eventId}`);
  }

  // Always respond 200 OK immediately so Quidax does not retry
  return res.status(200).json({ received: true });
});

app.listen(4000, () => console.log('Z-Crypt Quidax proxy running on :4000'));
