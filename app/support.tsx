import React, { useState, useCallback, useMemo } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowLeft,
  Headphones,
  Mail,
  Copy,
  CheckCircle2,
  Send,
  RotateCcw,
  Bot,
  UserCheck,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../constants/theme';
import * as KycStorage from '../services/kycStorage';

const SUPPORT_EMAIL = 'support@zcrypt.app';
const NICKNAME_STORAGE_KEY = 'zcrypt_user_crypto_nickname_v1';
const DISPLAY_FX_PREF_KEY = 'zcrypt_display_fx_mode';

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
  sender: 'assistant' | 'user';
  title?: string;
  body: string;
}

const ISSUE_FLOWS: IssueFlowConfig[] = [
  {
    id: 'ORDER_PAYOUT',
    label: 'Buy / Sell / NGN Payout',
    introReply:
      'Got it—let’s check your order or NGN bank settlement before handing you over to a Z-Crypt support agent.',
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
      'Let’s check your passkey wallet and multi-chain balance details before escalating to human support.',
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
      'Sorry about that—answer these two quick prompts and we’ll package the details for Z-Crypt support.',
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
  const [ticketId, setTicketId] = useState(() => createTicketId());
  const [selectedTopicId, setSelectedTopicId] = useState<IssueTopicId>('ORDER_PAYOUT');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [answerColumnInput, setAnswerColumnInput] = useState('');
  const [referenceInput, setReferenceInput] = useState('');
  const [displayName, setDisplayName] = useState('Z-Crypt Member');
  const [kycStatus, setKycStatus] = useState('Unverified');
  const [fxMode, setFxMode] = useState('NGN');
  const [copiedBrief, setCopiedBrief] = useState(false);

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
            if (nick && nick.trim()) setDisplayName(nick.trim());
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
            if (profile) {
              setKycStatus('NIN Verified');
              const derived =
                profile?.fullName ||
                profile?.name ||
                [profile?.firstName, profile?.lastName].filter(Boolean).join(' ');
              if (derived) setDisplayName(String(derived).trim());
            } else {
              setKycStatus('Unverified');
            }
          })
          .catch(() => {});
      }
    }, [])
  );

  const chatMessages = useMemo<ChatEntry[]>(() => {
    const items: ChatEntry[] = [
      {
        id: 'welcome',
        sender: 'assistant',
        title: 'Z-Crypt Guided Triage',
        body: 'Pick an issue category and answer the guided questions below. Your answers will be passed directly to a Z-Crypt human support agent so you do not have to repeat yourself.',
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

    if (isTriageComplete) {
      items.push({
        id: 'handoff-ready',
        sender: 'assistant',
        title: 'Ready for Z-Crypt Support Agent',
        body: 'Your guided answers are summarized below. Add an order ID or tx hash if you have one, then send or copy the handoff brief for the human support team.',
      });
    }

    return items;
  }, [activeFlow, answers, questionIndex, isTriageComplete]);

  const selectTopic = (topicId: IssueTopicId) => {
    setSelectedTopicId(topicId);
    setQuestionIndex(0);
    setAnswers({});
    setAnswerColumnInput('');
  };

  const resetChat = () => {
    setQuestionIndex(0);
    setAnswers({});
    setAnswerColumnInput('');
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
      `Z-CRYPT HUMAN SUPPORT HANDOFF`,
      `Ticket ID: ${ticketId}`,
      `Issue Category: ${activeFlow.label}`,
      `Order ID / Tx Hash: ${referenceInput.trim() || 'None provided'}`,
      `Member: ${displayName}`,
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
      if (typeof Clipboard?.setStringAsync === 'function') {
        await Clipboard.setStringAsync(brief);
      } else {
        await Share.share({ message: brief });
      }
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      Alert.alert('Copy Failed', 'Could not copy the support summary right now.');
    }
  };

  const handleConnectHumanSupport = async () => {
    const answeredCount = Object.values(answers).filter(
      (v) => v && v.trim().length > 0
    ).length;

    if (answeredCount === 0 && !answerColumnInput.trim()) {
      Alert.alert(
        'Answer At Least One Question',
        'Choose an option or type a reply in the answer box so the Z-Crypt support agent already has context.'
      );
      return;
    }

    const finalAnswers: Record<string, string> = { ...answers };
    if (currentQuestion && answerColumnInput.trim()) {
      finalAnswers[currentQuestion.id] = answerColumnInput.trim();
    }

    const qaLines = activeFlow.questions.map((q) => {
      const val = finalAnswers[q.id] || '(Not answered)';
      return `- ${q.prompt}\n  Answer: ${val}`;
    });

    const brief = [
      `Z-CRYPT HUMAN SUPPORT HANDOFF`,
      `Ticket ID: ${ticketId}`,
      `Issue Category: ${activeFlow.label}`,
      `Order ID / Tx Hash: ${referenceInput.trim() || 'None provided'}`,
      `Member: ${displayName}`,
      `KYC Status: ${kycStatus}`,
      `Display FX: ${fxMode}`,
      ``,
      `Guided Q&A Summary:`,
      ...qaLines,
    ].join('\n');

    const subject = encodeURIComponent(
      `[${ticketId}] ${activeFlow.label} — Z-Crypt Support`
    );
    const body = encodeURIComponent(brief);
    const mailtoUrl = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;

    try {
      const supported = await Linking.canOpenURL(mailtoUrl);
      if (!supported) {
        Alert.alert(
          'Handoff Prepared',
          `Send Ticket ${ticketId} to ${SUPPORT_EMAIL} with your pre-filled answers.`,
          [
            { text: 'Copy Handoff Brief', onPress: handleCopyBrief },
            { text: 'OK' },
          ]
        );
        return;
      }

      await Linking.openURL(mailtoUrl);
      setTicketId(createTicketId());
    } catch {
      Alert.alert(
        'Could Not Open Mail',
        `Email ${SUPPORT_EMAIL} with Ticket ${ticketId} and your answers.`
      );
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={Theme.textPrimary} />
          </TouchableOpacity>
          <View style={styles.rowGap}>
            <Headphones size={18} color={Theme.neonCyan} />
            <Text style={styles.headerTitle}>Customer Support</Text>
          </View>
          <TouchableOpacity style={styles.backBtn} onPress={resetChat}>
            <RotateCcw size={17} color={Theme.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.ticketStrip}>
          <View>
            <Text style={styles.miniLabel}>HANDOFF TICKET</Text>
            <Text style={styles.ticketValue}>{ticketId}</Text>
          </View>
          <TouchableOpacity style={styles.copyBtn} onPress={handleCopyBrief}>
            {copiedBrief ? (
              <CheckCircle2 size={14} color={Theme.neonGreen} />
            ) : (
              <Copy size={14} color={Theme.neonCyan} />
            )}
            <Text style={[styles.copyBtnText, copiedBrief && { color: Theme.neonGreen }]}>
              {copiedBrief ? 'Copied Brief' : 'Copy Brief'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.miniLabel}>1. CHOOSE WHAT YOU NEED HELP WITH</Text>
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
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubble,
                  isUser ? styles.userBubble : styles.assistantBubble,
                ]}
              >
                {msg.title && (
                  <View style={styles.bubbleHeaderRow}>
                    {isUser ? (
                      <UserCheck size={13} color={Theme.neonCyan} />
                    ) : (
                      <Bot size={14} color={Theme.neonGreen} />
                    )}
                    <Text style={styles.bubbleTitle}>{msg.title}</Text>
                  </View>
                )}
                <Text style={styles.bubbleText}>{msg.body}</Text>
              </View>
            );
          })}
        </View>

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

          <TouchableOpacity style={styles.primaryBtn} onPress={handleConnectHumanSupport}>
            <Mail size={16} color={Theme.darkTextOnNeon} />
            <Text style={styles.primaryBtnText}>
              Send Answers to Z-Crypt Support ({SUPPORT_EMAIL})
            </Text>
          </TouchableOpacity>
        </View>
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
