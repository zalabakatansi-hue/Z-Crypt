export type SupportedAsset = 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB';
export type TransactionFlow = 'BUY' | 'SELL' | 'SWAP' | 'SEND';

export interface MonetizationConfig {
  buySpreadPct: number;          // e.g. 0.015 = 1.5% markup above Quidax NGN ask rate
  sellSpreadPct: number;         // e.g. 0.012 = 1.2% discount below Quidax NGN bid rate
  sellFlatPayoutFeeNgn: number;  // User-facing NGN bank payout fee (covers Quidax ₦200 cost + margin)
  quidaxBankPayoutCostNgn: number; // Your actual Quidax NGN bank transfer cost (₦200)
  swapFeePct: number;            // e.g. 0.008 = 0.8% fee deducted before locking 15s swap quote
  sendConvenienceFeeUsd: number; // Flat convenience markup in USD equivalent on external sends
  stampDutyThresholdNgn: number; // Electronic money transfer levy threshold (₦10,000)
  stampDutyFlatNgn: number;      // Statutory ₦50 stamp duty on qualifying NGN transfers
}

export const ZCRYPT_FEE_CONFIG: MonetizationConfig = {
  buySpreadPct: 0.015,
  sellSpreadPct: 0.012,
  sellFlatPayoutFeeNgn: 300,
  quidaxBankPayoutCostNgn: 200,
  swapFeePct: 0.008,
  sendConvenienceFeeUsd: 0.5,
  stampDutyThresholdNgn: 10000,
  stampDutyFlatNgn: 50,
};

export interface QuoteBreakdown {
  flow: TransactionFlow;
  grossInput: number;
  baseRate: number;
  userEffectiveRate: number;
  platformFee: number;
  networkOrBankCost: number;
  statutoryChargeNgn: number;
  netUserReceives: number;
  zcryptNetProfitNgnOrUsd: number;
  currencyOut: string;
}

/**
 * BUY FLOW (NGN -> Crypto)
 * User enters NGN to spend; Z-Crypt applies FX spread on top of Quidax's ask rate.
 */
export function calculateBuyQuote(
  ngnSpendAmount: number,
  quidaxAskNgnPerAsset: number,
  asset: SupportedAsset,
  config: MonetizationConfig = ZCRYPT_FEE_CONFIG
): QuoteBreakdown {
  const userEffectiveRate = quidaxAskNgnPerAsset * (1 + config.buySpreadPct);
  const netCryptoReceives = ngnSpendAmount / userEffectiveRate;
  const rawCryptoEquivalent = ngnSpendAmount / quidaxAskNgnPerAsset;
  const spreadProfitInAsset = rawCryptoEquivalent - netCryptoReceives;
  const zcryptNetProfitNgn = spreadProfitInAsset * quidaxAskNgnPerAsset;

  return {
    flow: 'BUY',
    grossInput: ngnSpendAmount,
    baseRate: quidaxAskNgnPerAsset,
    userEffectiveRate,
    platformFee: Number(zcryptNetProfitNgn.toFixed(2)),
    networkOrBankCost: 0,
    statutoryChargeNgn: 0,
    netUserReceives: Number(netCryptoReceives.toFixed(6)),
    zcryptNetProfitNgnOrUsd: Number(zcryptNetProfitNgn.toFixed(2)),
    currencyOut: asset,
  };
}

/**
 * SELL FLOW (Crypto -> NGN Bank Payout)
 * User enters crypto amount; Z-Crypt applies FX spread + flat payout fee + statutory stamp duty.
 */
export function calculateSellQuote(
  cryptoAmount: number,
  quidaxBidNgnPerAsset: number,
  config: MonetizationConfig = ZCRYPT_FEE_CONFIG
): QuoteBreakdown {
  const grossNgnAtBase = cryptoAmount * quidaxBidNgnPerAsset;
  const userEffectiveRate = quidaxBidNgnPerAsset * (1 - config.sellSpreadPct);
  const ngnAfterSpread = cryptoAmount * userEffectiveRate;
  const spreadProfitNgn = grossNgnAtBase - ngnAfterSpread;

  const statutoryChargeNgn =
    ngnAfterSpread >= config.stampDutyThresholdNgn ? config.stampDutyFlatNgn : 0;

  const totalDeductionsNgn = config.sellFlatPayoutFeeNgn + statutoryChargeNgn;
  const netUserReceivesNgn = Math.max(0, ngnAfterSpread - totalDeductionsNgn);

  const payoutFeeMarginNgn =
    config.sellFlatPayoutFeeNgn - config.quidaxBankPayoutCostNgn;
  const zcryptNetProfitNgn = spreadProfitNgn + payoutFeeMarginNgn;

  return {
    flow: 'SELL',
    grossInput: cryptoAmount,
    baseRate: quidaxBidNgnPerAsset,
    userEffectiveRate,
    platformFee: Number((spreadProfitNgn + config.sellFlatPayoutFeeNgn).toFixed(2)),
    networkOrBankCost: config.quidaxBankPayoutCostNgn,
    statutoryChargeNgn,
    netUserReceives: Number(netUserReceivesNgn.toFixed(2)),
    zcryptNetProfitNgnOrUsd: Number(zcryptNetProfitNgn.toFixed(2)),
    currencyOut: 'NGN',
  };
}

/**
 * SWAP FLOW (Crypto <-> Crypto)
 * Deducts Z-Crypt's swap fee from input amount before executing Quidax 15s Instant Swap.
 */
export function calculateSwapQuote(
  fromAmount: number,
  quidaxSwapRate: number,
  toAsset: SupportedAsset,
  config: MonetizationConfig = ZCRYPT_FEE_CONFIG
): QuoteBreakdown {
  const zcryptFeeInSourceAsset = fromAmount * config.swapFeePct;
  const amountSentToQuidax = fromAmount - zcryptFeeInSourceAsset;
  const netUserReceives = amountSentToQuidax * quidaxSwapRate;

  return {
    flow: 'SWAP',
    grossInput: fromAmount,
    baseRate: quidaxSwapRate,
    userEffectiveRate: quidaxSwapRate * (1 - config.swapFeePct),
    platformFee: Number(zcryptFeeInSourceAsset.toFixed(6)),
    networkOrBankCost: 0,
    statutoryChargeNgn: 0,
    netUserReceives: Number(netUserReceives.toFixed(6)),
    zcryptNetProfitNgnOrUsd: Number((zcryptFeeInSourceAsset * quidaxSwapRate).toFixed(6)),
    currencyOut: toAsset,
  };
}

/**
 * SEND FLOW (External On-Chain Withdrawal)
 * Passes through Quidax network fee + adds Z-Crypt flat convenience fee.
 */
export function calculateSendQuote(
  sendAmount: number,
  quidaxNetworkFeeInAsset: number,
  assetUsdPrice: number,
  asset: SupportedAsset,
  config: MonetizationConfig = ZCRYPT_FEE_CONFIG
): QuoteBreakdown {
  const convenienceFeeInAsset =
    assetUsdPrice > 0 ? config.sendConvenienceFeeUsd / assetUsdPrice : 0;
  const totalFeeInAsset = quidaxNetworkFeeInAsset + convenienceFeeInAsset;
  const netRecipientGets = Math.max(0, sendAmount - totalFeeInAsset);

  return {
    flow: 'SEND',
    grossInput: sendAmount,
    baseRate: assetUsdPrice,
    userEffectiveRate: assetUsdPrice,
    platformFee: Number(convenienceFeeInAsset.toFixed(6)),
    networkOrBankCost: quidaxNetworkFeeInAsset,
    statutoryChargeNgn: 0,
    netUserReceives: Number(netRecipientGets.toFixed(6)),
    zcryptNetProfitNgnOrUsd: config.sendConvenienceFeeUsd,
    currencyOut: asset,
  };
}
