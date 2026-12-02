import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Shield, FileText, Scale } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';

type LegalTab = 'privacy' | 'terms' | 'risk';

export default function LegalScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab: LegalTab =
    params.tab === 'terms' || params.tab === 'risk' ? params.tab : 'privacy';

  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>Legal & Compliance</Text>
        </TouchableOpacity>

        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tabChip, activeTab === 'privacy' && styles.tabChipActive]}
            onPress={() => setActiveTab('privacy')}
          >
            <Shield size={14} color={activeTab === 'privacy' ? Theme.neonGreen : Theme.textSecondary} />
            <Text style={[styles.tabText, activeTab === 'privacy' && styles.tabTextActive]}>
              Privacy Policy
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabChip, activeTab === 'terms' && styles.tabChipActive]}
            onPress={() => setActiveTab('terms')}
          >
            <FileText size={14} color={activeTab === 'terms' ? Theme.neonGreen : Theme.textSecondary} />
            <Text style={[styles.tabText, activeTab === 'terms' && styles.tabTextActive]}>
              Terms of Use
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabChip, activeTab === 'risk' && styles.tabChipActive]}
            onPress={() => setActiveTab('risk')}
          >
            <Scale size={14} color={activeTab === 'risk' ? Theme.neonGreen : Theme.textSecondary} />
            <Text style={[styles.tabText, activeTab === 'risk' && styles.tabTextActive]}>
              Disclosures
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'privacy' && (
          <View style={styles.card}>
            <Text style={styles.docTitle}>Z-Crypt Privacy Policy</Text>
            <Text style={styles.updatedText}>Effective Date: December 2026</Text>

            <Text style={styles.sectionHeading}>1. Self-Custodial Key Architecture</Text>
            <Text style={styles.bodyText}>
              Z-Crypt is a non-custodial passkey wallet. Your cryptographic credentials and wallet
              identifiers are generated and stored locally inside your device's hardware-backed
              secure storage (iOS Keychain / Android Keystore) protected by biometric authentication.
              Z-Crypt never receives, stores, or has access to your private keys.
            </Text>

            <Text style={styles.sectionHeading}>2. Identity & NIN Verification Data (NDPR)</Text>
            <Text style={styles.bodyText}>
              To comply with Nigerian anti-money laundering and payout-matching standards, users
              initiating NGN fiat on-ramp or off-ramp payouts complete a one-time 11-digit National
              Identification Number (NIN) and live selfie verification. Your NIN and legal name are
              used strictly to verify identity ownership and ensure Nigerian bank payout recipients
              match your verified identity.
            </Text>

            <Text style={styles.sectionHeading}>3. Camera & Biometric Permissions</Text>
            <Text style={styles.bodyText}>
              Camera access is used solely when you capture a live verification selfie or scan a
              recipient wallet QR code. Biometric data (Face ID / Fingerprint) is processed locally
              by your operating system and is never transmitted to Z-Crypt servers.
            </Text>

            <Text style={styles.sectionHeading}>4. Data Retention & Local Deletion</Text>
            <Text style={styles.bodyText}>
              You may permanently clear your local wallet profile, saved payout bank accounts, and
              cached verification status from your device at any time via Account & Security → Reset
              Local App Data.
            </Text>
          </View>
        )}

        {activeTab === 'terms' && (
          <View style={styles.card}>
            <Text style={styles.docTitle}>Terms of Service</Text>
            <Text style={styles.updatedText}>Effective Date: December 2026</Text>

            <Text style={styles.sectionHeading}>1. Eligibility & Account Integrity</Text>
            <Text style={styles.bodyText}>
              You must be at least 18 years old and legally permitted to use digital asset services
              in your jurisdiction. For NGN bank transfers, the destination Nigerian bank account
              must belong to you and match your verified NIN legal name.
            </Text>

            <Text style={styles.sectionHeading}>2. Self-Custody Responsibility</Text>
            <Text style={styles.bodyText}>
              Blockchain transactions (Send and Cross-Chain Swap) are irreversible once broadcast to
              public networks. Always verify recipient addresses and network selections before
              authorizing a transaction with your device passkey.
            </Text>

            <Text style={styles.sectionHeading}>3. Fiat On-Ramp & Off-Ramp Partners</Text>
            <Text style={styles.bodyText}>
              NGN checkout collections and NGN bank transfers are processed through licensed
              Nigerian payment infrastructure partners. Exchange rates and network fees are displayed
              prior to confirmation.
            </Text>
          </View>
        )}

        {activeTab === 'risk' && (
          <View style={styles.card}>
            <Text style={styles.docTitle}>Digital Asset & Rate Disclosures</Text>
            <Text style={styles.updatedText}>Important Consumer Notice</Text>

            <Text style={styles.sectionHeading}>Market Volatility</Text>
            <Text style={styles.bodyText}>
              Digital assets such as BTC, SOL, BNB, and USD-pegged stablecoins carry market,
              liquidity, and smart-contract risks. Asset prices and USD/NGN conversion rates
              fluctuate in real time.
            </Text>

            <Text style={styles.sectionHeading}>Non-Advisory Platform</Text>
            <Text style={styles.bodyText}>
              Z-Crypt provides self-custodial software tools and fiat settlement routing. Nothing in
              this application constitutes financial, investment, legal, or tax advice.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  headerTitle: { color: Theme.textPrimary, fontSize: 20, fontWeight: '800' },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tabChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  tabChipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  tabText: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800' },
  tabTextActive: { color: Theme.neonGreen },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  docTitle: { color: Theme.textPrimary, fontSize: 18, fontWeight: '900' },
  updatedText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 4, marginBottom: 14 },
  sectionHeading: { color: Theme.neonGreen, fontSize: 13, fontWeight: '800', marginTop: 14, marginBottom: 6 },
  bodyText: { color: Theme.textSecondary, fontSize: 13, lineHeight: 20 },
});
