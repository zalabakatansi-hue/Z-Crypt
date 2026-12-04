const express = require('express');

const app = express();
app.use(express.json({ limit: '1mb' }));

// In-memory store for quick testing; swap with Redis / Postgres / Firestore in production
const tickets = new Map();

function buildTicketResponse(ticket) {
  return {
    ticketId: ticket.ticketId,
    status: ticket.status,
    queuePosition: ticket.queuePosition,
    assignedAgentName: ticket.assignedAgentName,
    messages: ticket.messages,
    updatedAt: ticket.updatedAt,
  };
}

// 1. Create ticket from Z-Crypt guided triage payload
app.post('/tickets', (req, res) => {
  const {
    ticketId,
    category,
    referenceId,
    memberName,
    kycStatus,
    fxMode,
    answers,
  } = req.body || {};

  if (!ticketId || typeof ticketId !== 'string') {
    return res.status(400).json({ error: 'ticketId is required' });
  }

  const now = new Date().toISOString();
  const existing = tickets.get(ticketId);

  if (existing) {
    return res.status(200).json(buildTicketResponse(existing));
  }

  const queuedCount = Array.from(tickets.values()).filter(
    (t) => t.status === 'queued'
  ).length;

  const formattedAnswers = Array.isArray(answers)
    ? answers
        .map((a) => `- ${a.question || a.questionId}: ${a.answer || '—'}`)
        .join('\n')
    : 'No triage answers provided';

  const newTicket = {
    ticketId: ticketId.trim(),
    category: category || 'General',
    referenceId: referenceId || 'None provided',
    memberName: memberName || 'Z-Crypt Member',
    kycStatus: kycStatus || 'Unverified',
    fxMode: fxMode || 'NGN',
    answers: Array.isArray(answers) ? answers : [],
    status: 'queued',
    queuePosition: queuedCount + 1,
    assignedAgentName: null,
    messages: [
      {
        id: `sys-${Date.now()}`,
        sender: 'system',
        body: `Ticket ${ticketId.trim()} queued (#${queuedCount + 1}). A Z-Crypt support agent has received your ${category || 'support'} triage summary.`,
        createdAt: now,
      },
      {
        id: `ctx-${Date.now() + 1}`,
        sender: 'system',
        body: `Context attached — Ref: ${referenceId || 'None'} | KYC: ${kycStatus || 'Unverified'} | FX: ${fxMode || 'NGN'}\n${formattedAnswers}`,
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  tickets.set(newTicket.ticketId, newTicket);

  // Optional: forward newTicket to Slack / Discord / Telegram webhook if configured
  if (process.env.SUPPORT_ALERT_WEBHOOK_URL) {
    fetch(process.env.SUPPORT_ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'support.ticket.created',
        ticket: newTicket,
      }),
    }).catch(() => {});
  }

  return res.status(201).json(buildTicketResponse(newTicket));
});

// 2. Poll ticket status and live chat messages
app.get('/tickets/:ticketId', (req, res) => {
  const ticket = tickets.get(req.params.ticketId);
  if (!ticket) {
    return res.status(404).json({ error: 'Ticket not found' });
  }
  return res.status(200).json(buildTicketResponse(ticket));
});

// 3. Append a follow-up message from the user in the app
app.post('/tickets/:ticketId/messages', (req, res) => {
  const ticket = tickets.get(req.params.ticketId);
  if (!ticket) {
    return res.status(404).json({ error: 'Ticket not found' });
  }

  const { body, senderName } = req.body || {};
  if (!body || typeof body !== 'string' || !body.trim()) {
    return res.status(400).json({ error: 'Message body is required' });
  }

  const now = new Date().toISOString();
  ticket.messages.push({
    id: `msg-${Date.now()}`,
    sender: 'user',
    senderName: senderName || ticket.memberName,
    body: body.trim(),
    createdAt: now,
  });
  ticket.updatedAt = now;

  return res.status(201).json(buildTicketResponse(ticket));
});

// 4. Inbound webhook for human support agents to assign & reply
app.post('/webhooks/support/agent-reply', (req, res) => {
  const secret = process.env.SUPPORT_WEBHOOK_SECRET;
  if (secret && req.headers['x-support-secret'] !== secret) {
    return res.status(401).json({ error: 'Unauthorized webhook request' });
  }

  const { ticketId, agentName, message, status } = req.body || {};
  const ticket = tickets.get(ticketId);
  if (!ticket) {
    return res.status(404).json({ error: 'Ticket not found' });
  }

  const now = new Date().toISOString();
  if (agentName) {
    ticket.assignedAgentName = agentName;
  }
  if (status && ['queued', 'assigned', 'resolved'].includes(status)) {
    ticket.status = status;
  } else if (!ticket.assignedAgentName) {
    ticket.status = 'assigned';
    ticket.assignedAgentName = 'Z-Crypt Agent';
  }

  if (message && String(message).trim()) {
    ticket.messages.push({
      id: `agt-${Date.now()}`,
      sender: 'agent',
      senderName: ticket.assignedAgentName || 'Z-Crypt Agent',
      body: String(message).trim(),
      createdAt: now,
    });
  }

  ticket.updatedAt = now;
  return res.status(200).json(buildTicketResponse(ticket));
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Z-Crypt Support webhook server listening on :${PORT}`);
});
