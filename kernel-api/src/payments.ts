import {
  PaymentRequest,
  PaymentStatus,
  PaymentStatusResponse,
  PublicPaymentObject,
  SovereignConfig,
} from './types';

const ROUTER_TIMEOUT_MS = 10_000;

interface RouterPaymentObject {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  reference: string;
  createdAt: number;
  expiresAt: number;
  rails: PublicPaymentObject['rails'];
  settledRail?: string;
  settledAt?: number;
  settlementProof?: PublicPaymentObject['settlementProof'];
}

async function routerFetch<T>(routerUrl: string, path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ROUTER_TIMEOUT_MS);

  try {
    const response = await fetch(`${routerUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers as Record<string, string>),
      },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Router request failed: ${response.status} ${text}`);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function buildPollUrl(kernelDomain: string, paymentId: string): string {
  const base = kernelDomain.replace(/\/$/, '');
  if (base) {
    return `${base}/v1/payment/${paymentId}/status`;
  }
  return `/v1/payment/${paymentId}/status`;
}

function toPublicPayment(payment: RouterPaymentObject, kernelDomain: string): PublicPaymentObject {
  return {
    id: payment.id,
    status: payment.status,
    amount: payment.amount,
    currency: payment.currency,
    reference: payment.reference,
    createdAt: payment.createdAt,
    expiresAt: payment.expiresAt,
    pollUrl: buildPollUrl(kernelDomain, payment.id),
    rails: payment.rails,
    settledRail: payment.settledRail,
    settledAt: payment.settledAt,
    settlementProof: payment.settlementProof,
  };
}

export async function createPayment(
  params: PaymentRequest,
  _config: SovereignConfig,
  routerUrl: string,
  kernelDomain: string,
  merchantId: string,
): Promise<PublicPaymentObject> {
  const payment = await routerFetch<RouterPaymentObject>(routerUrl, '/payment', {
    method: 'POST',
    body: JSON.stringify({
      amount: params.amount,
      currency: params.currency,
      reference: params.reference,
      merchantId,
      railPreference: params.railPreference ?? 'auto',
      expiryMinutes: params.expiryMinutes,
    }),
  });

  return toPublicPayment(payment, kernelDomain);
}

export async function getPayment(
  paymentId: string,
  routerUrl: string,
  kernelDomain: string,
): Promise<PublicPaymentObject> {
  const payment = await routerFetch<RouterPaymentObject>(routerUrl, `/payment/${paymentId}`);
  return toPublicPayment(payment, kernelDomain);
}

export async function getPaymentStatus(
  paymentId: string,
  routerUrl: string,
): Promise<PaymentStatusResponse> {
  return routerFetch<PaymentStatusResponse>(routerUrl, `/payment/${paymentId}/status`);
}
