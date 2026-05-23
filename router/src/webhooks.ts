import { createHmac } from 'crypto';
import { WebhookPayload } from './types';

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function signPayload(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

async function deliverWebhook(url: string, payload: WebhookPayload, secret: string): Promise<boolean> {
  const body = JSON.stringify(payload);
  const signature = signPayload(body, secret);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Kernel-Signature': signature,
    },
    body,
  });

  return response.ok;
}

export async function fireWebhook(event: string, payment: WebhookPayload['payment']): Promise<void> {
  const webhookUrl = process.env.WEBHOOK_URL;
  const webhookSecret = process.env.WEBHOOK_SECRET;

  if (!webhookUrl) {
    return;
  }

  if (!webhookSecret) {
    console.error('WEBHOOK_SECRET is not set — skipping webhook delivery');
    return;
  }

  const payload: WebhookPayload = {
    event,
    payment,
    timestamp: Date.now(),
  };

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const success = await deliverWebhook(webhookUrl, payload, webhookSecret);
      if (success) {
        return;
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`Webhook delivery attempt ${attempt + 1} failed: ${message}`);
    }

    if (attempt < MAX_RETRIES - 1) {
      const delay = BASE_DELAY_MS * Math.pow(2, attempt);
      await sleep(delay);
    }
  }

  console.error(`Webhook delivery failed after ${MAX_RETRIES} attempts for payment ${payment.id}`);
}
