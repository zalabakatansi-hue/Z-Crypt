import * as SecureStore from 'expo-secure-store';

const SAVED_ACCOUNTS_KEY = 'zcrypt_saved_ngn_payout_accounts';

export interface SavedPayoutAccount {
  id: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  lastUsedAt: string;
}

export async function getSavedPayoutAccounts(): Promise<SavedPayoutAccount[]> {
  try {
    const raw = await SecureStore.getItemAsync(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function savePayoutAccount(
  account: Omit<SavedPayoutAccount, 'id' | 'lastUsedAt'>
): Promise<SavedPayoutAccount[]> {
  const existing = await getSavedPayoutAccounts();
  const cleanAcct = account.accountNumber.replace(/\D/g, '');
  const cleanCode = account.bankCode.trim();

  const filtered = existing.filter(
    (item) => !(item.accountNumber === cleanAcct && item.bankCode === cleanCode)
  );

  const updated: SavedPayoutAccount[] = [
    {
      id: `${cleanCode}-${cleanAcct}`,
      bankCode: cleanCode,
      bankName: account.bankName.trim() || 'Nigerian Bank',
      accountNumber: cleanAcct,
      accountName: account.accountName.trim() || 'VERIFIED ACCOUNT HOLDER',
      lastUsedAt: new Date().toISOString(),
    },
    ...filtered,
  ].slice(0, 6);

  await SecureStore.setItemAsync(SAVED_ACCOUNTS_KEY, JSON.stringify(updated));
  return updated;
}
