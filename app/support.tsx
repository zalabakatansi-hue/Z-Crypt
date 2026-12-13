import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Share,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import {
  ArrowLeft,
  Headphones,
  Copy,
  CheckCircle2,
  Send,
  RotateCcw,
  Bot,
  UserCheck,
  Clock,
  RefreshCw,
  Mail,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../constants/theme';
import * as KycStorage from '../services/kycStorage';
import * as SupportApi from '../services/supportApi';
import { useAuth } from '../services/authContext';

const NICKNAME_STORAGE_KEY = 'zcrypt_user_crypto_nickname_v1';
const DISPLAY_FX_PREF_KEY = 'zcrypt_display_fx_mode';
const LIVE_POLL_INTERVAL_MS = 6_000;
const SUPPORT_EMAIL = 'tansi@zcrypt.ng';

type IssueTopicId = 'ORDER_PAYOUT' | 'NIN_KYC' | 'WALLET_BALANCE' | 'APP_BUG';

interface GuidedQuestion {
  id: string;
  prompt: string;
  options: string[];
}

interface IssueFlowConfig {
  id: IssueTopicId;
  label: string;
  introReply: string;
  questions: GuidedQuestion[];
}

interface ChatEntry {
  id: string;
  sender: 'assistant' | 'user' | 'agent' | 'system';
  title?: string;
  body: string;
}

const ISSUE_FLOWS: IssueFlowConfig[] = [
  {
    id: 'ORDER_PAYOUT',
    label: 'Buy / Sell / NGN Payout',
    introReply:
      'Got it—let’s check your order or NGN bank settlement before connecting you to a Z-Crypt support agent.',
    questions: [
      {
        id: 'q_order_stage',
        prompt: '1. Which part of the order is affected?',
        options: [
          'Buy Crypto (NGN -> Crypto)',
          'Sell Crypto (Crypto -> NGN)',
          'Swap or On-Chain Send',
        ],
      },
      {
        id: 'q_order_state',
        prompt: '2. What is happening right now?',
        options: [
          'Stuck in Pending Settlement',
          'Paid NGN, crypto not credited',
          'Bank payout delayed / rejected',
        ],
      },
      {
        id: 'q_order_urgent',
        prompt: '3. Did you already complete payment or sign the transaction?',
        options: ['Yes, already paid/signed', 'No, not yet', 'Not sure'],
      },
    ],
  },
  {
    id: 'NIN_KYC',
    label: 'NIN & KYC Verification',
    introReply:
      'Let’s gather a quick snapshot of your NIN verification status so our team can assist faster.',
    questions: [
      {
        id: 'q_kyc_step',
        prompt: '1. Where did verification run into trouble?',
        options: [
          '11-digit NIN lookup',
          'Live selfie capture/match',
          'Name mismatch on bank payout',
        ],
      },
      {
        id: 'q_kyc_error',
        prompt: '2. Did you see an error message or get stuck loading?',
        options: [
          'Error message shown',
          'Stuck loading / timed out',
          'Status looks wrong',
        ],
      },
    ],
  },
  {
    id: 'WALLET_BALANCE',
    label: 'Passkey & Balances',
    introReply:
      'Let’s check your passkey wallet and multi-chain balance details before queuing human support.',
    questions: [
      {
        id: 'q_bal_issue',
        prompt: '1. What balance or wallet issue are you seeing?',
        options: [
          'Balance not updating after sync',
          'Missing token / wrong network',
          'Passkey / Face ID prompt issue',
        ],
      },
      {
        id: 'q_bal_token',
        prompt: '2. Which asset or network is involved?',
        options: ['USDC / USDT', 'BTC / SOL / BNB', 'Multiple / Not sure'],
      },
    ],
  },
  {
    id: 'APP_BUG',
    label: 'Bug / App Issue',
    introReply:
      'Sorry about that—answer these two quick prompts and we’ll route your session to Z-Crypt support.',
    questions: [
      {
        id: 'q_bug_where',
        prompt: '1. Which screen were you on when it happened?',
        options: [
          'Home / Portfolio',
          'Transaction History / Sidebar',
          'Buy / Sell / Swap / Profile',
        ],
      },
      {
        id: 'q_bug_repeat',
        prompt: '2. Does it happen every time you retry?',
        options: ['Yes, every time', 'Only once / sometimes', 'After app update'],
      },
    ],
  },
];

function createTicketId(): string {
  const suffix = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `ZC-${suffix}`;
}

export default function SystemSupportScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [ticketId, setTicketId] = useState(() => createTicketId());
  const [selectedTopicId, setSelectedTopicId] = useState<IssueTopicId>('ORDER_PAYOUT');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [answerColumnInput, setAnswerColumnInput] = useState('');
  const [referenceInput, setReferenceInput] = useState('');
  const [liveReplyInput, setLiveReplyInput] = useState('');
  const [localDisplayName, setLocalDisplayName] = useState('');
  const [localKycVerified, setLocalKycVerified] = useState(false);
  const [fxMode, setFxMode] = useState('NGN');
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [submittingQueue, setSubmittingQueue] = useState(false);
  const [refreshingQueue, setRefreshingQueue] = useState(false);
  const [liveSession, setLiveSession] = useState<SupportApi.SupportTicketSession | null>(null);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';
  const displayName =
    user?.fullName || formattedTag || localDisplayName || 'Z-Crypt Member';
  const kycStatus =
    localKycVerified || String(user?.kycStatus || '').toUpperCase() === 'VERIFIED'
      ? 'NIN Verified'
      : 'Unverified';

  const activeFlow = useMemo(
    () => ISSUE_FLOWS.find((f) => f.id === selectedTopicId) || ISSUE_FLOWS[0],
    [selectedTopicId]
  );

  const currentQuestion = activeFlow.questions[questionIndex] || null;
  const isTriageComplete = questionIndex >= activeFlow.questions.length;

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

      SupportApi.getActiveSupportSession()
        .then((existing) => {
          if (existing) {
            setLiveSession(existing);
            setTicketId(existing.ticketId);
            setReferenceInput(existing.referenceId === 'None provided' ? '' : existing.referenceId);
            const matchedFlow = ISSUE_FLOWS.find((f) => f.label === existing.category);
            if (matchedFlow) {
              setSelectedTopicId(matchedFlow.id);
              const restoredAnswers: Record<string, string> = {};
              existing.answers.forEach((item) => {
                restoredAnswers[item.questionId] = item.answer;
              });
              setAnswers(restoredAnswers);
              setQuestionIndex(matchedFlow.questions.length);
            }
          }
        })
        .catch(() => {});
    }, [])
  );

  useEffect(() => {
    if (!liveSession || liveSession.status === 'resolved') return;

    const interval = setInterval(() => {
      SupportApi.fetchSupportTicketUpdates(liveSession)
        .then((updated) => {
          setLiveSession(updated);
        })
        .catch(() => {});
    }, LIVE_POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [liveSession]);

  const chatMessages = useMemo<ChatEntry[]>(() => {
    const items: ChatEntry[] = [
      {
        id: 'welcome',
        sender: 'assistant',
        title: 'Z-Crypt Guided Triage',
        body: 'Pick an issue category and answer the guided questions below. Your answers go straight into the Z-Crypt live support queue so a human agent steps in with full context.',
      },
      {
        id: `topic-${activeFlow.id}`,
        sender: 'user',
        body: `Issue Area: ${activeFlow.label}`,
      },
      {
        id: `intro-${activeFlow.id}`,
        sender: 'assistant',
        body: activeFlow.introReply,
      },
    ];

    activeFlow.questions.forEach((q, idx) => {
      const ans = answers[q.id];
      if (idx <= questionIndex || ans) {
        items.push({
          id: `q-${q.id}`,
          sender: 'assistant',
          body: q.prompt,
        });
      }
      if (ans) {
        items.push({
          id: `a-${q.id}`,
          sender: 'user',
          body: ans,
        });
      }
    });

    if (liveSession) {
      liveSession.messages.forEach((m) => {
        items.push({
          id: m.id,
          sender: m.sender,
          title:
            m.sender === 'agent'
              ? m.senderName || 'Z-Crypt Support Agent'
              : m.sender === 'system'
              ? 'Live Queue Status'
              : undefined,
          body: m.body,
        });
      });
    } else if (isTriageComplete) {
      items.push({
        id: 'handoff-ready',
        sender: 'assistant',
        title: 'Ready to Join Live Queue',
        body: 'Your guided answers are ready. Add an order ID or tx hash if you have one, then tap Join Live Support Queue below.',
      });
    }

    return items;
  }, [activeFlow, answers, questionIndex, isTriageComplete, liveSession]);

  const selectTopic = (topicId: IssueTopicId) => {
    if (liveSession) {
      Alert.alert(
        'Active Support Ticket',
        'Reset the current ticket first if you want to start a new triage topic.'
      );
      return;
    }
    setSelectedTopicId(topicId);
    setQuestionIndex(0);
    setAnswers({});
    setAnswerColumnInput('');
  };

  const resetChat = async () => {
    if (liveSession) {
      await SupportApi.upsertLocalSupportSession({
        ...liveSession,
        status: 'resolved',
        updatedAt: new Date().toISOString(),
      });
    }
    setLiveSession(null);
    setQuestionIndex(0);
    setAnswers({});
    setAnswerColumnInput('');
    setLiveReplyInput('');
    setReferenceInput('');
    setTicketId(createTicketId());
  };

  const submitAnswerForCurrentQuestion = (rawAnswer: string) => {
    const trimmed = rawAnswer.trim();
    if (!trimmed || !currentQuestion) return;

    setAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: trimmed,
    }));
    setAnswerColumnInput('');
    setQuestionIndex((prev) => prev + 1);
  };

  const buildSupportHandoffBrief = () => {
    const qaLines = activeFlow.questions.map((q) => {
      const val = answers[q.id] || '(Skipped)';
      return `- ${q.prompt}\n  Answer: ${val}`;
    });

    return [
      `Z-CRYPT LIVE SUPPORT HANDOFF`,
      `Ticket ID: ${ticketId}`,
      `Support Desk: ${SUPPORT_EMAIL}`,
      `Issue Category: ${activeFlow.label}`,
      `Order ID / Tx Hash: ${referenceInput.trim() || 'None provided'}`,
      `Member: ${displayName}`,
      ...(formattedTag ? [`Z-Crypt Tag: ${formattedTag}`] : []),
      ...(user?.id ? [`Account ID: ${user.id}`] : []),
      `KYC Status: ${kycStatus}`,
      `Display FX: ${fxMode}`,
      ``,
      `Guided Q&A Summary:`,
      ...qaLines,
    ].join('\n');
  };

  const handleCopyBrief = async () => {
    const brief = buildSupportHandoffBrief();
    try {
      await Share.share({ message: brief });
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      Alert.alert('Share Failed', 'Could not share or copy the support summary right now.');
    }
  };

  const handleEmailSupport = async () => {
    const subject = encodeURIComponent(`Z-Crypt Support [${ticketId}] - ${activeFlow.label}`);
    const body = encodeURIComponent(buildSupportHandoffBrief());
    const mailtoUrl = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
    try {
      await Linking.openURL(mailtoUrl);
    } catch {
      Alert.alert('Email Client Unavailable', `Send your ticket details to ${SUPPORT_EMAIL}.`);
    }
  };

  const handleJoinLiveQueue = async () => {
    const finalAnswers: Record<string, string> = { ...answers };
    if (currentQuestion && answerColumnInput.trim()) {
      finalAnswers[currentQuestion.id] = answerColumnInput.trim();
      setAnswers(finalAnswers);
      setAnswerColumnInput('');
      setQuestionIndex(activeFlow.questions.length);
    }

    const answeredCount = Object.values(finalAnswers).filter(
      (v) => v && v.trim().length > 0
    ).length;

    if (answeredCount === 0) {
      Alert.alert(
        'Answer At Least One Question',
        'Choose an option or type a reply in the answer box so the Z-Crypt support agent already has context.'
      );
      return;
    }

    setSubmittingQueue(true);
    try {
      const structuredAnswers: SupportApi.SupportAnswerItem[] = activeFlow.questions.map(
        (q) => ({
          questionId: q.id,
          question: q.prompt,
          answer: finalAnswers[q.id] || '(Not answered)',
        })
      );

      const session = await SupportApi.submitSupportTicket({
        ticketId,
        category: activeFlow.label,
        referenceId: referenceInput.trim() || 'None provided',
        memberName: formattedTag ? `${displayName} (${formattedTag})` : displayName,
        kycStatus,
        fxMode,
        answers: structuredAnswers,
        ...(user?.id ? { userId: user.id } : {}),
        ...(formattedTag ? { zcryptTag: formattedTag } : {}),
      } as any);

      setLiveSession(session);
    } finally {
      setSubmittingQueue(false);
    }
  };

  const handleRefreshQueue = async () => {
    if (!liveSession) return;
    setRefreshingQueue(true);
    try {
      const updated = await SupportApi.fetchSupportTicketUpdates(liveSession);
      setLiveSession(updated);
    } finally {
      setRefreshingQueue(false);
    }
  };

  const handleSendLiveReply = async () => {
    if (!liveSession || !liveReplyInput.trim()) return;
    const text = liveReplyInput.trim();
    setLiveReplyInput('');
    const updated = await SupportApi.sendSupportLiveReply(liveSession, text);
    setLiveSession(updated);
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={Theme.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <View style={styles.rowGap}>
              <Headphones size={18} color={Theme.neonCyan} />
              <Text style={styles.headerTitle}>Customer Support</Text>
            </View>
            {formattedTag ? <Text style={styles.headerTag}>{formattedTag}</Text> : null}
          </View>
          <TouchableOpacity style={styles.backBtn} onPress={resetChat}>
            <RotateCcw size={17} color={Theme.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.ticketStrip}>
          <View>
            <Text style={styles.miniLabel}>LIVE QUEUE TICKET</Text>
            <Text style={styles.ticketValue}>{ticketId}</Text>
          </View>
          <View style={styles.rowGap}>
            <TouchableOpacity style={styles.copyBtn} onPress={handleEmailSupport}>
              <Mail size={14} color={Theme.neonCyan} />
              <Text style={styles.copyBtnText}>Email</Text>
            </TouchableOpacity>
            {liveSession && (
              <TouchableOpacity
                style={styles.copyBtn}
                onPress={handleRefreshQueue}
                disabled={refreshingQueue}
              >
                {refreshingQueue ? (
                  <ActivityIndicator size="small" color={Theme.neonCyan} />
                ) : (
                  <RefreshCw size={14} color={Theme.neonCyan} />
                )}
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.copyBtn} onPress={handleCopyBrief}>
              {copiedBrief ? (
                <CheckCircle2 size={14} color={Theme.neonGreen} />
              ) : (
                <Copy size={14} color={Theme.neonCyan} />
              )}
              <Text style={[styles.copyBtnText, copiedBrief && { color: Theme.neonGreen }]}>
                {copiedBrief ? 'Shared' : 'Share Brief'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {liveSession && (
          <View style={styles.queueBanner}>
            <View style={styles.rowGap}>
              <Clock size={15} color={Theme.neonGreen} />
              <Text style={styles.queueBannerTitle}>
                {liveSession.status === 'assigned'
                  ? `Connected with ${liveSession.assignedAgentName || 'Z-Crypt Agent'}`
                  : `In Live Support Queue${
                      liveSession.queuePosition ? ` • Position #${liveSession.queuePosition}` : ''
                    }`}
              </Text>
            </View>
            <Text style={styles.queueBannerSub}>
              {liveSession.syncedWithBackend
                ? `Synced with Z-Crypt live support endpoint (${SUPPORT_EMAIL}). Replies appear below automatically.`
                : `Ticket queued locally with full triage context. You can also reach ${SUPPORT_EMAIL} directly via Email.`}
            </Text>
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.miniLabel}>1. ISSUE CATEGORY</Text>
          <View style={styles.topicWrap}>
            {ISSUE_FLOWS.map((flow) => {
              const active = flow.id === selectedTopicId;
              return (
                <TouchableOpacity
                  key={flow.id}
                  style={[styles.topicChip, active && styles.topicChipActive]}
                  onPress={() => selectTopic(flow.id)}
                >
                  <Text style={[styles.topicText, active && styles.topicTextActive]}>
                    {flow.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.chatBox}>
          {chatMessages.map((msg) => {
            const isUser = msg.sender === 'user';
            const isAgent = msg.sender === 'agent';
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubble,
                  isUser
                    ? styles.userBubble
                    : isAgent
                    ? styles.agentBubble
                    : styles.assistantBubble,
                ]}
              >
                {msg.title && (
                  <View style={styles.bubbleHeaderRow}>
                    {isUser ? (
                      <UserCheck size={13} color={Theme.neonCyan} />
                    ) : isAgent ? (
                      <Headphones size={14} color={Theme.neonCyan} />
                    ) : (
                      <Bot size={14} color={Theme.neonGreen} />
                    )}
                    <Text
                      style={[
                        styles.bubbleTitle,
                        isAgent && { color: Theme.neonCyan },
                      ]}
                    >
                      {msg.title}
                    </Text>
                  </View>
                )}
                <Text style={styles.bubbleText}>{msg.body}</Text>
              </View>
            );
          })}
        </View>

        {liveSession ? (
          <View style={styles.card}>
            <Text style={styles.miniLabel}>LIVE CHAT WITH Z-CRYPT SUPPORT</Text>
            <View style={styles.answerColumnRow}>
              <TextInput
                style={styles.answerInput}
                value={liveReplyInput}
                onChangeText={setLiveReplyInput}
                placeholder="Send a follow-up message to the agent..."
                placeholderTextColor={Theme.textSecondary}
                onSubmitEditing={handleSendLiveReply}
              />
              <TouchableOpacity style={styles.sendSmallBtn} onPress={handleSendLiveReply}>
                <Send size={16} color={Theme.darkTextOnNeon} />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            {currentQuestion ? (
              <View style={styles.card}>
                <Text style={styles.miniLabel}>
                  GUIDED QUESTION ({questionIndex + 1} OF {activeFlow.questions.length})
                </Text>
                <Text style={styles.questionPrompt}>{currentQuestion.prompt}</Text>

                <View style={styles.optionsCol}>
                  {currentQuestion.options.map((opt) => (
                    <TouchableOpacity
                      key={opt}
                      style={styles.optionBtn}
                      activeOpacity={0.8}
                      onPress={() => submitAnswerForCurrentQuestion(opt)}
                    >
                      <Text style={styles.optionBtnText}>{opt}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.miniLabel, { marginTop: 14 }]}>
                  OR TYPE YOUR ANSWER IN THIS COLUMN
                </Text>
                <View style={styles.answerColumnRow}>
                  <TextInput
                    style={styles.answerInput}
                    value={answerColumnInput}
                    onChangeText={setAnswerColumnInput}
                    placeholder="Write your answer here..."
                    placeholderTextColor={Theme.textSecondary}
                    onSubmitEditing={() => submitAnswerForCurrentQuestion(answerColumnInput)}
                  />
                  <TouchableOpacity
                    style={styles.sendSmallBtn}
                    onPress={() => submitAnswerForCurrentQuestion(answerColumnInput)}
                  >
                    <Send size={16} color={Theme.darkTextOnNeon} />
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.miniLabel}>PRE-FILLED CONTEXT FOR Z-CRYPT AGENT</Text>
                {activeFlow.questions.map((q) => (
                  <View key={q.id} style={styles.summaryRow}>
                    <Text style={styles.summaryQ}>{q.prompt}</Text>
                    <Text style={styles.summaryA}>{answers[q.id] || '—'}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.card}>
              <Text style={styles.miniLabel}>ORDER ID OR TX HASH (OPTIONAL)</Text>
              <TextInput
                style={styles.refInput}
                value={referenceInput}
                onChangeText={setReferenceInput}
                placeholder="e.g. ord_12345 or 0xabc..."
                placeholderTextColor={Theme.textSecondary}
                autoCapitalize="none"
              />

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleJoinLiveQueue}
                disabled={submittingQueue}
              >
                {submittingQueue ? (
                  <ActivityIndicator size="small" color={Theme.darkTextOnNeon} />
                ) : (
                  <Headphones size={16} color={Theme.darkTextOnNeon} />
                )}
                <Text style={styles.primaryBtnText}>
                  {submittingQueue
                    ? 'Joining Support Queue...'
                    : 'Join Live Support Queue'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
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
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ticketStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Theme.card,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 12,
  },
  miniLabel: {
    color: Theme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  ticketValue: {
    color: Theme.neonGreen,
    fontSize: 15,
    fontWeight: '900',
    fontFamily: 'monospace',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  copyBtnText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  queueBanner: {
    backgroundColor: '#07291E',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    marginBottom: 12,
  },
  queueBannerTitle: { color: Theme.neonGreen, fontSize: 13, fontWeight: '900' },
  queueBannerSub: { color: Theme.textPrimary, fontSize: 11, marginTop: 4, lineHeight: 16 },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 12,
  },
  topicWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topicChip: {
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 11,
  },
  topicChipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  topicText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700' },
  topicTextActive: { color: Theme.neonGreen, fontWeight: '800' },
  chatBox: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 12,
    gap: 10,
  },
  bubble: {
    borderRadius: 14,
    padding: 12,
    maxWidth: '92%',
  },
  assistantBubble: {
    alignSelf: 'flex-start',
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  agentBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: Theme.neonGreen,
  },
  bubbleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  bubbleTitle: { color: Theme.neonGreen, fontSize: 11, fontWeight: '900' },
  bubbleText: { color: Theme.textPrimary, fontSize: 13, lineHeight: 18 },
  questionPrompt: {
    color: Theme.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 10,
  },
  optionsCol: { gap: 8 },
  optionBtn: {
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 13,
  },
  optionBtnText: { color: Theme.textPrimary, fontSize: 13, fontWeight: '700' },
  answerColumnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  answerInput: {
    flex: 1,
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 13,
  },
  sendSmallBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Theme.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRow: {
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
  },
  summaryQ: { color: Theme.textSecondary, fontSize: 11, fontWeight: '700' },
  summaryA: { color: Theme.neonGreen, fontSize: 13, fontWeight: '800', marginTop: 3 },
  refInput: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 13,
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
});
