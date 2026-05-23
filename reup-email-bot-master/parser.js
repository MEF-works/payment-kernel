'use strict';

/**
 * Deterministic parser for payment confirmation emails.
 * Extracts amount, order reference, sender, and payment method from subject/body.
 * Extend patterns here for additional providers; no logic changes elsewhere.
 */

// Amount: $X.XX or X.XX
const AMOUNT_REGEX = /\$?\s*(\d+\.\d{2})\s*(?:USD)?/;

// Order reference: "Order-{id}" or "order {id}" (Firestore IDs are alphanumeric)
const ORDER_REF_REGEX = /Order[-:\s]+([A-Za-z0-9_-]{8,})/i;

// Sender / handle: "from @handle", "from Name", "@handle"
const SENDER_REGEX = /(?:from|by)\s*(?:@)?([A-Za-z0-9_.-]+)/i;
const HANDLE_REGEX = /@([A-Za-z0-9_.-]+)/;

// Provider hints (subject/body)
const CASHAPP_HINTS = ['cash app', 'cashapp', 'cash.app'];
const VENMO_HINTS = ['venmo'];
const PAYPAL_HINTS = ['paypal', 'paypal.me'];

function parseAmount(text) {
  if (!text) return null;
  const m = text.match(AMOUNT_REGEX);
  return m ? parseFloat(m[1]) : null;
}

function parseOrderId(text) {
  if (!text) return null;
  const m = text.match(ORDER_REF_REGEX);
  return m ? m[1].trim() : null;
}

function parseSender(text) {
  if (!text) return null;
  const from = text.match(SENDER_REGEX);
  if (from) return from[1].trim();
  const handle = text.match(HANDLE_REGEX);
  return handle ? handle[1].trim() : null;
}

function inferPaymentMethod(subject, body) {
  const combined = `${subject || ''} ${body || ''}`.toLowerCase();
  if (CASHAPP_HINTS.some((h) => combined.includes(h))) return 'cashapp';
  if (VENMO_HINTS.some((h) => combined.includes(h))) return 'venmo';
  if (PAYPAL_HINTS.some((h) => combined.includes(h))) return 'paypal';
  return 'cashapp'; // default
}

/**
 * Parse a single email for P2P order payment confirmation.
 * Returns null if not a payment confirmation or missing required fields.
 */
function parseOrderPayment(subject, body, messageId) {
  const amount = parseAmount(subject) || parseAmount(body);
  const orderId = parseOrderId(subject) || parseOrderId(body);
  if (!amount || !orderId) return null;

  const senderHandle = parseSender(subject) || parseSender(body) || 'email-parsed';
  const paymentMethod = inferPaymentMethod(subject, body);
  const txId = messageId || `email-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return { orderId, amount, senderHandle, paymentMethod, txId };
}

/**
 * Parse for merchant onboarding payment (optional; may need uid mapping elsewhere).
 */
function parseOnboardingPayment(subject, body, messageId) {
  const amount = parseAmount(subject) || parseAmount(body);
  if (!amount) return null;

  const txId = messageId || `onboard-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return { amount, txId };
}

module.exports = {
  parseOrderPayment,
  parseOnboardingPayment,
  parseAmount,
  parseOrderId,
  parseSender,
  inferPaymentMethod,
};
