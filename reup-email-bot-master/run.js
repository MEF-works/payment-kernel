'use strict';

require('dotenv').config();
const { ImapFlow } = require('imapflow');
const { parseOrderPayment } = require('./parser.js');
const { notifyPaymentStatus } = require('./api.js');

const POLL_INTERVAL_MS = Math.max(5000, (Number(process.env.POLL_INTERVAL_SEC) || 60) * 1000);
const P2P_ORACLE_URL = process.env.P2P_ORACLE_URL || '';
const CONFIRM_SECRET = process.env.CONFIRM_SECRET || '';
const IMAP_HOST = process.env.IMAP_HOST || '';
const IMAP_PORT = Number(process.env.IMAP_PORT) || 993;
const IMAP_USER = process.env.IMAP_USER || '';
const IMAP_PASSWORD = process.env.IMAP_PASSWORD || '';
const IMAP_MAILBOX = process.env.IMAP_MAILBOX || 'INBOX';
const ALLOWED_SENDERS = process.env.ALLOWED_SENDERS
  ? process.env.ALLOWED_SENDERS.split(',').map((s) => s.trim().toLowerCase())
  : [];

const processedUids = new Set();

function log(level, msg, data = {}) {
  const ts = new Date().toISOString();
  console.log(JSON.stringify({ ts, level, msg, ...data }));
}

function getSenderEmail(envelope) {
  if (!envelope || !envelope.from || !envelope.from.length) return '';
  const from = envelope.from[0];
  return (from && (from.address || from)) || '';
}

function isAllowedSender(envelope) {
  if (ALLOWED_SENDERS.length === 0) return true;
  const email = getSenderEmail(envelope).toLowerCase();
  return ALLOWED_SENDERS.some((s) => email.includes(s));
}

async function processMailbox(client) {
  const lock = await client.getMailboxLock(IMAP_MAILBOX);
  try {
    const uids = await client.search({ seen: false }, { uid: true });
    if (uids.length === 0) return;
    const messages = await client.fetchAll(uids, { envelope: true, source: true }, { uid: true });
    for (const msg of messages) {
      const uid = msg.uid;
      if (processedUids.has(uid)) continue;
      if (!isAllowedSender(msg.envelope)) continue;
      const subject = (msg.envelope && msg.envelope.subject) || '';
      const body = (msg.source && msg.source.toString('utf8')) || '';
      const messageId = (msg.envelope && msg.envelope.messageId) || String(uid);
      const parsed = parseOrderPayment(subject, body, messageId);
      if (!parsed) continue;
      processedUids.add(uid);
      const payload = {
        orderId: parsed.orderId,
        amount: parsed.amount,
        txId: parsed.txId,
        paymentMethod: parsed.paymentMethod,
        senderHandle: parsed.senderHandle,
        currency: 'USD',
        timestamp: new Date().toISOString(),
      };
      try {
        const result = await notifyPaymentStatus(P2P_ORACLE_URL, CONFIRM_SECRET, payload);
        if (result.ok) {
          log('info', 'Payment confirmed', { orderId: parsed.orderId, uid, status: result.status });
        } else {
          log('warn', 'P2P oracle rejected confirmation', { orderId: parsed.orderId, uid, status: result.status, body: result.body });
        }
      } catch (err) {
        log('error', 'Failed to call p2p-oracle', { orderId: parsed.orderId, uid, error: err.message });
      }
    }
  } finally {
    lock.release();
  }
}

async function run() {
  if (!P2P_ORACLE_URL || !CONFIRM_SECRET || !IMAP_HOST || !IMAP_USER || !IMAP_PASSWORD) {
    log('error', 'Missing required env: P2P_ORACLE_URL, CONFIRM_SECRET, IMAP_HOST, IMAP_USER, IMAP_PASSWORD');
    process.exit(1);
  }
  const client = new ImapFlow({
    host: IMAP_HOST,
    port: IMAP_PORT,
    secure: true,
    auth: { user: IMAP_USER, pass: IMAP_PASSWORD },
    logger: false,
  });
  try {
    await client.connect();
    await client.mailboxOpen(IMAP_MAILBOX);
    log('info', 'Email bot started', { mailbox: IMAP_MAILBOX, pollIntervalSec: POLL_INTERVAL_MS / 1000 });
    for (;;) {
      await processMailbox(client);
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
  } catch (err) {
    log('error', 'Fatal error', { error: err.message });
    process.exit(1);
  } finally {
    await client.logout();
  }
}

run();
