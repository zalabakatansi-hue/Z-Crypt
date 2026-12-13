import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Linking,
  Share,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import {
  ArrowLeft,
  MessageSquarePlus,
  Star,
  Send,
  Mail,
  Share2,
  CheckCircle2,
  Sparkles,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../constants/theme';
import * as KycStorage from '../services/kycStorage';
import * as FeedbackApi from '../services/feedbackApi';
import { useAuth } from '../services/authContext';

const FEEDBACK_EMAIL = 'feedback@zcrypt.app';
const NICKNAME_STORAGE_KEY = 'zcrypt_user_crypto_nickname_v1';
const DISPLAY_FX_PREF_KEY = 'zcrypt_display_fx_mode';

const CATEGORIES: FeedbackApi.FeedbackCategory[] = [
  'Bug Report',
  'Feature Request',
  'UI / UX Polish',
  'Speed & Reliability',
];

const SCREEN_AREAS = [
  'Home / Portfolio',
  'Buy / Sell / NGN Payout',
  'Swap / Send / Receive',
  'NIN / Profile',
  'Sidebar / Notifications',
];

function createFeedbackId(): string {
  const suffix = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `FB-${suffix}`;
}

export default function UserFeedbackScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [feedbackId, setFeedbackId] = useState(() => createFeedbackId());
  const [category, setCategory] = useState<FeedbackApi.FeedbackCategory>('Feature Request');
  const [rating, setRating] = useState<number>(5);
  const [screenArea, setScreenArea] = useState<string>('Home / Portfolio');
  const [message, setMessage] = useState('');
  const [followUpInput, setFollowUpInput] = useState('');
  const [localDisplayName, setLocalDisplayName] = useState('');
  const [localKycVerified, setLocalKycVerified] = useState(false);
  const [fxMode, setFxMode] = useState('NGN');
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<FeedbackApi.FeedbackSubmissionItem[]>([]);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';
  const displayName =
    user?.fullName || formattedTag || localDisplayName || 'Z-Crypt Tester';
  const kycStatus =
    localKycVerified || String(user?.kycStatus || '').toUpperCase() === 'VERIFIED'
      ? 'NIN Verified'
      : 'Unverified';

  useFocusEffect(
    useCallback(() => {
      if (typeof SecureStore.getItemAsync === 'function') {
        SecureStore.getItemAsync(NICKNAME_STORAGE_KEY)
          .then((nick) => {
            if (nick && nick.trim()) setLocalDisplayName(nick.trim());
          })
          .catch(() => {});

        SecureStore.getItemAsync(DISPLAY_FX_PREF_KEY)
          .then((fx) => {
            if (fx === 'USD' || fx === 'NGN') setFxMode(fx);
          })
          .catch(() => {});
      }

      if (typeof KycStorage.getVerifiedNinProfile === 'function') {
        KycStorage.getVerifiedNinProfile()
          .then((profile: any) => {
            if (!profile) {
              setLocalKycVerified(false);
              return;
            }
            setLocalKycVerified(true);
            const derived =
              profile?.fullName ||
              profile?.name ||
              [profile?.firstName, profile?.lastName].filter(Boolean).join(' ');
            if (derived) setLocalDisplayName(String(derived).trim());
          })
          .catch(() => {});
      }

      FeedbackApi.getFeedbackHistory()
        .then((items) => setHistory(items))
        .catch(() => {});
    }, [])
  );

  const buildFeedbackDigest = () => {
    return [
      `Z-CRYPT USER FEEDBACK`,
      `Feedback ID: ${feedbackId}`,
      `Category: ${category}`,
      `Rating: ${rating}/5 Stars`,
      `App Area: ${screenArea}`,
      `Tester: ${displayName}${formattedTag ? ` (${formattedTag})` : ''} (${kycStatus} • ${fxMode})`,
      ...(user?.id ? [`Account ID: ${user.id}`] : []),
      ``,
      `Notes:`,
      message.trim() || '(No details entered)',
    ].join('\n');
  };

  const handleSubmitInApp = async () => {
    const trimmed = message.trim();
    if (!trimmed) {
      Alert.alert(
        'Add Your Feedback',
        'Type a quick note about what worked well, what felt slow, or a feature you want to see.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await FeedbackApi.submitUserFeedback({
        feedbackId,
        category,
        rating,
        screenArea,
        summary: trimmed,
        memberName: formattedTag ? `${displayName} (${formattedTag})` : displayName,
        kycStatus,
        fxMode,
        ...(user?.id ? { userId: user.id } : {}),
        ...(formattedTag ? { zcryptTag: formattedTag } : {}),
      } as any);

      setHistory((prev) => [created, ...prev]);
      setMessage('');
      setFeedbackId(createFeedbackId());
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendEmailFallback = async () => {
    if (!message.trim()) {
      Alert.alert('Add Your Feedback', 'Enter your feedback message before sending via email.');
      return;
    }

    const subject = encodeURIComponent(`[${feedbackId}] Z-Crypt Feedback — ${category}`);
    const body = encodeURIComponent(buildFeedbackDigest());
    const mailtoUrl = `mailto:${FEEDBACK_EMAIL}?subject=${subject}&body=${body}`;

    try {
      const supported = await Linking.canOpenURL(mailtoUrl);
      if (!supported) {
        await Share.share({ message: buildFeedbackDigest() });
        return;
      }
      await Linking.openURL(mailtoUrl);
    } catch {
      await Share.share({ message: buildFeedbackDigest() });
    }
  };

  const handleShareFeedback = async () => {
    try {
      await Share.share({ message: buildFeedbackDigest() });
    } catch {
      // Ignore share cancel
    }
  };

  const handleAppendNote = async (targetFeedbackId: string) => {
    if (!followUpInput.trim()) return;
    const text = followUpInput.trim();
    setFollowUpInput('');
    const updated = await FeedbackApi.appendFeedbackNote(targetFeedbackId, text);
    setHistory(updated);
  };

  const latestSubmission = history[0] || null;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={Theme.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <View style={styles.rowGap}>
              <MessageSquarePlus size={18} color={Theme.neonGreen} />
              <Text style={styles.headerTitle}>User Feedback</Text>
            </View>
            {formattedTag ? <Text style={styles.headerTag}>{formattedTag}</Text> : null}
          </View>
          <TouchableOpacity style={styles.backBtn} onPress={handleShareFeedback}>
            <Share2 size={17} color={Theme.neonCyan} />
          </TouchableOpacity>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <Sparkles size={16} color={Theme.neonGreen} />
              <Text style={styles.heroTitle}>Shape Z-Crypt Beta</Text>
            </View>
            <Text style={styles.idBadge}>{feedbackId}</Text>
          </View>
          <Text style={styles.heroSub}>
            Spot a bug, slow payout, or UI improvement? Drop your feedback directly into our product thread or send it via email.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.miniLabel}>1. HOW IS YOUR EXPERIENCE SO FAR?</Text>
          <View style={styles.starRow}>
            {[1, 2, 3, 4, 5].map((star) => {
              const filled = star <= rating;
              return (
                <TouchableOpacity
                  key={star}
                  style={[styles.starBtn, filled && styles.starBtnActive]}
                  onPress={() => setRating(star)}
                >
                  <Star
                    size={20}
                    color={filled ? Theme.neonGreen : Theme.textSecondary}
                    fill={filled ? Theme.neonGreen : 'transparent'}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.miniLabel, { marginTop: 14 }]}>2. FEEDBACK TYPE</Text>
          <View style={styles.chipWrap}>
            {CATEGORIES.map((item) => {
              const active = category === item;
              return (
                <TouchableOpacity
                  key={item}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setCategory(item)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {item}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.miniLabel, { marginTop: 14 }]}>3. WHICH PART OF THE APP?</Text>
          <View style={styles.chipWrap}>
            {SCREEN_AREAS.map((area) => {
              const active = screenArea === area;
              return (
                <TouchableOpacity
                  key={area}
                  style={[styles.chip, active && styles.chipCyanActive]}
                  onPress={() => setScreenArea(area)}
                >
                  <Text style={[styles.chipText, active && styles.chipCyanTextActive]}>
                    {area}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.miniLabel, { marginTop: 14 }]}>4. YOUR MESSAGE</Text>
          <TextInput
            style={styles.textArea}
            value={message}
            onChangeText={setMessage}
            placeholder="Tell us what happened, what felt great, or what we should improve..."
            placeholderTextColor={Theme.textSecondary}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
          />

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleSubmitInApp}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={Theme.darkTextOnNeon} />
            ) : (
              <Send size={16} color={Theme.darkTextOnNeon} />
            )}
            <Text style={styles.primaryBtnText}>
              {submitting ? 'Sending Feedback...' : 'Send Feedback In-App'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.secondaryBtn} onPress={handleSendEmailFallback}>
            <Mail size={15} color={Theme.neonCyan} />
            <Text style={styles.secondaryBtnText}>Send via Email ({FEEDBACK_EMAIL})</Text>
          </TouchableOpacity>
        </View>

        {latestSubmission && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                <CheckCircle2 size={16} color={Theme.neonGreen} />
                <Text style={styles.threadTitle}>
                  Recent Thread ({latestSubmission.feedbackId})
                </Text>
              </View>
              <Text style={styles.threadMeta}>
                {latestSubmission.rating}/5 ★ • {latestSubmission.category}
              </Text>
            </View>

            <View style={styles.threadBox}>
              {latestSubmission.messages.map((msg) => {
                const isUser = msg.sender === 'user';
                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.bubble,
                      isUser ? styles.userBubble : styles.systemBubble,
                    ]}
                  >
                    <Text style={styles.bubbleText}>{msg.body}</Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.followUpRow}>
              <TextInput
                style={styles.followUpInput}
                value={followUpInput}
                onChangeText={setFollowUpInput}
                placeholder="Add a follow-up note to this feedback..."
                placeholderTextColor={Theme.textSecondary}
                onSubmitEditing={() => handleAppendNote(latestSubmission.feedbackId)}
              />
              <TouchableOpacity
                style={styles.sendSmallBtn}
                onPress={() => handleAppendNote(latestSubmission.feedbackId)}
              >
                <Send size={15} color={Theme.darkTextOnNeon} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerCenter: { alignItems: 'center' },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.border,
  },
  headerTitle: { color: Theme.textPrimary, fontSize: 17, fontWeight: '900' },
  headerTag: { color: Theme.neonGreen, fontSize: 11, fontWeight: '800', marginTop: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroCard: {
    backgroundColor: '#07291E',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    marginBottom: 12,
  },
  heroTitle: { color: Theme.neonGreen, fontSize: 14, fontWeight: '900' },
  idBadge: {
    color: Theme.neonCyan,
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  heroSub: { color: Theme.textPrimary, fontSize: 12, marginTop: 6, lineHeight: 17 },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 12,
  },
  miniLabel: {
    color: Theme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  starRow: { flexDirection: 'row', gap: 10 },
  starBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  starBtnActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 11,
  },
  chipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  chipCyanActive: { backgroundColor: '#071F29', borderColor: Theme.neonCyan },
  chipText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: Theme.neonGreen, fontWeight: '800' },
  chipCyanTextActive: { color: Theme.neonCyan, fontWeight: '800' },
  textArea: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13,
    minHeight: 96,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 14,
  },
  primaryBtnText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 10,
  },
  secondaryBtnText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  threadTitle: { color: Theme.textPrimary, fontSize: 13, fontWeight: '900' },
  threadMeta: { color: Theme.textSecondary, fontSize: 11, fontWeight: '700' },
  threadBox: { marginTop: 12, gap: 8 },
  bubble: { borderRadius: 13, padding: 11, maxWidth: '92%' },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: Theme.neonGreen,
  },
  systemBubble: {
    alignSelf: 'flex-start',
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  bubbleText: { color: Theme.textPrimary, fontSize: 12, lineHeight: 17 },
  followUpRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  followUpInput: {
    flex: 1,
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
  },
  sendSmallBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Theme.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
