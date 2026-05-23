'use strict';

const crypto = require('crypto');

/**
 * Sign payload with WEBHOOK_SECRET (HMAC-SHA256) for backend verification.
 */
function signPayload(payload, secret) {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const hash = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return `sha256=${hash}`;
}

/**
 * POST to p2p-oracle: P2P payment confirmation from email bot.
 */
async function notifyPaymentStatus(baseUrl, confirmSecret, payload) {
  const url = `${baseUrl.replace(/\/$/, '')}/confirm`;
  const body = {
    reference: payload.orderId,
    amount: payload.amount,
    platform: payload.paymentMethod || 'cashapp',
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${confirmSecret}`,
    },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, status: res.status, body: await res.text() };
}

/**
 * POST to backend: onboarding payment expected (optional).
 */
async function notifyPaymentExpected(baseUrl, payload) {
  const url = `${baseUrl.replace(/\/$/, '')}/api/merchant/notify-payment-expected`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, status: res.status, body: await res.text() };
}

/**
 * POST to backend: onboarding payment verified (optional).
 */
async function verifyOnboardingPayment(baseUrl, payload) {
  const url = `${baseUrl.replace(/\/$/, '')}/api/merchant/verify-onboarding-payment`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, status: res.status, body: await res.text() };
}

module.exports = {
  signPayload,
  notifyPaymentStatus,
  notifyPaymentExpected,
  verifyOnboardingPayment,
};
