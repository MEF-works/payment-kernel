import { createHmac, timingSafeEqual } from 'crypto';
import { KernelEvent, PublicPaymentObject } from './types';

function parsePayload(payload: string): Record<string, unknown> | null {
  try {
    return JSON.parse(payload) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function verifyEvent(
  payload: string,
  signature: string,
  secret: string,
): KernelEvent | null {
  if (!secret || !signature) {
    return null;
  }

  try {
    const expected = createHmac('sha256', secret).update(payload).digest('hex');
    const provided = signature.replace(/^sha256=/, '');

    if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'))) {
      return null;
    }
  } catch {
    return null;
  }

  const body = parsePayload(payload);
  if (!body) {
    return null;
  }

  const event = body.event as string | undefined;
  const payment = body.payment as PublicPaymentObject | undefined;
  const timestamp = body.timestamp as number | undefined;

  if (event === 'payment.settled' && payment) {
    return { type: 'payment.settled', data: payment };
  }

  if (event === 'payment.expired' && payment) {
    return {
      type: 'payment.expired',
      data: { id: payment.id, reference: payment.reference },
    };
  }

  if (event === 'payment.failed' && payment) {
    return {
      type: 'payment.failed',
      data: {
        id: payment.id,
        reference: payment.reference,
        reason: (body.reason as string) ?? 'Payment failed',
      },
    };
  }

  if (payment?.status === 'settled') {
    return { type: 'payment.settled', data: payment };
  }

  if (payment?.status === 'expired') {
    return {
      type: 'payment.expired',
      data: { id: payment.id, reference: payment.reference },
    };
  }

  if (payment?.status === 'failed') {
    return {
      type: 'payment.failed',
      data: {
        id: payment.id,
        reference: payment.reference,
        reason: 'Payment failed',
      },
    };
  }

  void timestamp;
  return null;
}
