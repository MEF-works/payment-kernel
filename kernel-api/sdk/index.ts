import { createHmac, timingSafeEqual } from 'crypto';
import {
  KernelEvent,
  PaymentRequest,
  PaymentStatus,
  PublicPaymentObject,
} from './types';

export * from './types';

const DEFAULT_TIMEOUT_MS = 10_000;

export interface SovereignKernelOptions {
  configPath?: string;
  apiUrl?: string;
  apiKey?: string;
  webhookSecret?: string;
}

export class SovereignKernel {
  private readonly apiUrl: string;
  private readonly apiKey?: string;
  private readonly webhookSecret: string;

  constructor(options: SovereignKernelOptions = {}) {
    this.apiUrl = (options.apiUrl ?? process.env.KERNEL_API_URL ?? 'http://localhost:3010').replace(
      /\/$/,
      '',
    );
    this.apiKey = options.apiKey ?? process.env.API_KEY;
    this.webhookSecret = options.webhookSecret ?? process.env.WEBHOOK_SECRET ?? '';
    void options.configPath;
  }

  private async apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init?.headers as Record<string, string>),
      };

      if (this.apiKey) {
        headers['X-API-Key'] = this.apiKey;
      }

      const response = await fetch(`${this.apiUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers,
      });

      if (!response.ok) {
        throw new Error(`Kernel API error: ${response.status}`);
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  async createPayment(params: PaymentRequest): Promise<PublicPaymentObject> {
    return this.apiFetch<PublicPaymentObject>('/v1/payment', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async getPaymentStatus(paymentId: string): Promise<PaymentStatus> {
    const result = await this.apiFetch<{ status: PaymentStatus }>(`/v1/payment/${paymentId}/status`);
    return result.status;
  }

  verifyEvent(payload: string, signature: string): KernelEvent | null {
    if (!this.webhookSecret || !signature) {
      return null;
    }

    try {
      const expected = createHmac('sha256', this.webhookSecret).update(payload).digest('hex');
      const provided = signature.replace(/^sha256=/, '');

      if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'))) {
        return null;
      }
    } catch {
      return null;
    }

    try {
      const body = JSON.parse(payload) as {
        event?: string;
        payment?: PublicPaymentObject;
        reason?: string;
      };

      if (body.event === 'payment.settled' && body.payment) {
        return { type: 'payment.settled', data: body.payment };
      }

      if (body.event === 'payment.expired' && body.payment) {
        return {
          type: 'payment.expired',
          data: { id: body.payment.id, reference: body.payment.reference },
        };
      }

      if (body.event === 'payment.failed' && body.payment) {
        return {
          type: 'payment.failed',
          data: {
            id: body.payment.id,
            reference: body.payment.reference,
            reason: body.reason ?? 'Payment failed',
          },
        };
      }

      return null;
    } catch {
      return null;
    }
  }
}
