export type SupportedAsset = 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB' | 'ETH' | 'TON';
export type TransactionFlow = 'BUY' | 'SELL' | 'SWAP' | 'SEND';

export interface MonetizationConfig {
  buySpreadPct: number; // e.g. 0.015 = 1.5% markup above Quidax NGN ask rate
  sellSpreadPct: number; // e.g. 0.012 = 1.2% discount below Quidax NGN bid rate
  sellFlatPayoutFeeNgn: number; // User-facing NGN bank payout fee (covers Quidax ₦200 cost + margin)
  quidaxBankPayoutCostNgn: number; // Your actual Quidax NGN bank transfer cost (₦200)
  swapFeePct: number; // e.g. 0.008 = 0.8% fee deducted before locking 15s swap quote
  sendConvenienceFeeUsd: number; // Flat convenience markup in USD equivalent on external sends
  stampDutyThresholdNgn: number; // Electronic money transfer levy threshold (₦10,000)
  stampDutyFlatNgn: number; // Statutory ₦50 stamp duty on qualifying NGN transfers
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

const ASSET_DECIMALS: Record<SupportedAsset, number> = {
  USDC: 2,
  USDT: 2,
  BTC: 8,
  ETH: 6,
  SOL: 6,
  BNB: 6,
  TON: 4,
};

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function assertPositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${label}: must be a positive finite number.`);
  }
}

function getDecimals(asset: SupportedAsset | string): number {
  return ASSET_DECIMALS[asset as SupportedAsset] ?? 6;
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
  assertPositiveFinite(ngnSpendAmount, 'NGN spend amount');
  assertPositiveFinite(quidaxAskNgnPerAsset, 'Quidax ask rate');

  const userEffectiveRate = quidaxAskNgnPerAsset * (1 + Math.max(0, config.buySpreadPct));
  const netCryptoReceives = ngnSpendAmount / userEffectiveRate;
  const rawCryptoEquivalent = ngnSpendAmount / quidaxAskNgnPerAsset;
  const spreadProfitInAsset = Math.max(0, rawCryptoEquivalent - netCryptoReceives);
  const zcryptNetProfitNgn = spreadProfitInAsset * quidaxAskNgnPerAsset;

  return {
    flow: 'BUY',
    grossInput: roundTo(ngnSpendAmount, 2),
    baseRate: roundTo(quidaxAskNgnPerAsset, 2),
    userEffectiveRate: roundTo(userEffectiveRate, 2),
    platformFee: roundTo(zcryptNetProfitNgn, 2),
    networkOrBankCost: 0,
    statutoryChargeNgn: 0,
    netUserReceives: roundTo(netCryptoReceives, getDecimals(asset)),
    zcryptNetProfitNgnOrUsd: roundTo(zcryptNetProfitNgn, 2),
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
  assertPositiveFinite(cryptoAmount, 'crypto amount');
  assertPositiveFinite(quidaxBidNgnPerAsset, 'Quidax bid rate');

  const grossNgnAtBase = cryptoAmount * quidaxBidNgnPerAsset;
  const userEffectiveRate = quidaxBidNgnPerAsset * (1 - Math.max(0, config.sellSpreadPct));
  const ngnAfterSpread = cryptoAmount * userEffectiveRate;
  const spreadProfitNgn = Math.max(0, grossNgnAtBase - ngnAfterSpread);

  const statutoryChargeNgn =
    ngnAfterSpread >= config.stampDutyThresholdNgn ? config.stampDutyFlatNgn : 0;

  const totalDeductionsNgn = config.sellFlatPayoutFeeNgn + statutoryChargeNgn;
  const netUserReceivesNgn = Math.max(0, ngnAfterSpread - totalDeductionsNgn);

  const payoutFeeMarginNgn =
    ngnAfterSpread >= config.sellFlatPayoutFeeNgn
      ? config.sellFlatPayoutFeeNgn - config.quidaxBankPayoutCostNgn
      : 0;
  const zcryptNetProfitNgn = spreadProfitNgn + payoutFeeMarginNgn;

  return {
    flow: 'SELL',
    grossInput: cryptoAmount,
    baseRate: roundTo(quidaxBidNgnPerAsset, 2),
    userEffectiveRate: roundTo(userEffectiveRate, 2),
    platformFee: roundTo(spreadProfitNgn + config.sellFlatPayoutFeeNgn, 2),
    networkOrBankCost: config.quidaxBankPayoutCostNgn,
    statutoryChargeNgn,
    netUserReceives: roundTo(netUserReceivesNgn, 2),
    zcryptNetProfitNgnOrUsd: roundTo(zcryptNetProfitNgn, 2),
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
  assertPositiveFinite(fromAmount, 'swap input amount');
  assertPositiveFinite(quidaxSwapRate, 'swap rate');

  const safeSwapFeePct = Math.max(0, Math.min(0.5, config.swapFeePct));
  const zcryptFeeInSourceAsset = fromAmount * safeSwapFeePct;
  const amountSentToQuidax = Math.max(0, fromAmount - zcryptFeeInSourceAsset);
  const netUserReceives = amountSentToQuidax * quidaxSwapRate;
  const outDecimals = getDecimals(toAsset);

  return {
    flow: 'SWAP',
    grossInput: fromAmount,
    baseRate: roundTo(quidaxSwapRate, outDecimals),
    userEffectiveRate: roundTo(quidaxSwapRate * (1 - safeSwapFeePct), outDecimals),
    platformFee: roundTo(zcryptFeeInSourceAsset, 6),
    networkOrBankCost: 0,
    statutoryChargeNgn: 0,
    netUserReceives: roundTo(netUserReceives, outDecimals),
    zcryptNetProfitNgnOrUsd: roundTo(zcryptFeeInSourceAsset * quidaxSwapRate, outDecimals),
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
  assertPositiveFinite(sendAmount, 'send amount');
  assertPositiveFinite(assetUsdPrice, 'asset USD price');

  const safeNetworkFee = Math.max(0, quidaxNetworkFeeInAsset);
  const convenienceFeeInAsset = config.sendConvenienceFeeUsd / assetUsdPrice;
  const totalFeeInAsset = safeNetworkFee + convenienceFeeInAsset;
  const netRecipientGets = Math.max(0, sendAmount - totalFeeInAsset);
  const outDecimals = getDecimals(asset);

  const earnedConvenienceUsd =
    sendAmount > totalFeeInAsset ? config.sendConvenienceFeeUsd : 0;

  return {
    flow: 'SEND',
    grossInput: sendAmount,
    baseRate: roundTo(assetUsdPrice, 2),
    userEffectiveRate: roundTo(assetUsdPrice, 2),
    platformFee: roundTo(convenienceFeeInAsset, outDecimals),
    networkOrBankCost: roundTo(safeNetworkFee, outDecimals),
    statutoryChargeNgn: 0,
    netUserReceives: roundTo(netRecipientGets, outDecimals),
    zcryptNetProfitNgnOrUsd: roundTo(earnedConvenienceUsd, 2),
    currencyOut: asset,
  };
}
