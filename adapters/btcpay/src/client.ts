const BTCPAY_TIMEOUT_MS = 10_000;

function getConfig(): { baseUrl: string; storeId: string; apiKey: string } {
  const baseUrl = process.env.BTCPAY_URL ?? '';
  const storeId = process.env.BTCPAY_STORE_ID ?? '';
  const apiKey = process.env.BTCPAY_API_KEY ?? '';
  return { baseUrl, storeId, apiKey };
}

async function btcpayFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const { baseUrl, apiKey } = getConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BTCPAY_TIMEOUT_MS);

  try {
    return await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `token ${apiKey}`,
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string>),
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

export interface BtcpayInvoice {
  id: string;
  status: string;
  expirationTime: number;
  amount: string;
  currency: string;
}

export interface BtcpayPaymentMethod {
  paymentMethod: string;
  destination: string;
  amount: string;
  rate: string;
}

export async function checkBtcpayHealth(): Promise<{ healthy: boolean; reason?: string }> {
  const { baseUrl } = getConfig();
  if (!baseUrl) {
    return { healthy: false, reason: 'BTCPAY_URL not configured' };
  }

  try {
    const response = await btcpayFetch('/health');
    return { healthy: response.ok, reason: response.ok ? undefined : `HTTP ${response.status}` };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { healthy: false, reason: message };
  }
}

export async function createInvoice(
  amount: number,
  currency: string,
  reference: string,
  kernelPaymentId: string,
): Promise<BtcpayInvoice> {
  const { storeId } = getConfig();
  const response = await btcpayFetch(`/api/v1/stores/${storeId}/invoices`, {
    method: 'POST',
    body: JSON.stringify({
      amount: amount.toFixed(2),
      currency,
      metadata: { reference, kernelPaymentId },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`BTCPay create invoice failed: ${response.status} ${text}`);
  }

  return (await response.json()) as BtcpayInvoice;
}

export async function getInvoice(invoiceId: string): Promise<BtcpayInvoice> {
  const { storeId } = getConfig();
  const response = await btcpayFetch(`/api/v1/stores/${storeId}/invoices/${invoiceId}`);

  if (!response.ok) {
    throw new Error(`BTCPay get invoice failed: ${response.status}`);
  }

  return (await response.json()) as BtcpayInvoice;
}

export async function getOnChainPaymentMethod(invoiceId: string): Promise<BtcpayPaymentMethod | null> {
  const { storeId } = getConfig();
  const response = await btcpayFetch(
    `/api/v1/stores/${storeId}/invoices/${invoiceId}/payment-methods`,
  );

  if (!response.ok) {
    return null;
  }

  const methods = (await response.json()) as BtcpayPaymentMethod[];
  return (
    methods.find((m) => m.paymentMethod.includes('BTC') || m.paymentMethod.includes('OnChain')) ??
    methods[0] ??
    null
  );
}

export function mapBtcpayStatus(status: string): import('./types').PaymentStatus {
  switch (status) {
    case 'New':
      return 'pending';
    case 'Processing':
      return 'confirming';
    case 'Settled':
      return 'settled';
    case 'Expired':
      return 'expired';
    case 'Invalid':
      return 'failed';
    default:
      return 'pending';
  }
}

export async function getInvoicePayments(
  invoiceId: string,
): Promise<Array<{ id: string; transactionId?: string }>> {
  const { storeId } = getConfig();
  const response = await btcpayFetch(
    `/api/v1/stores/${storeId}/invoices/${invoiceId}/payments`,
  );

  if (!response.ok) {
    return [];
  }

  return (await response.json()) as Array<{ id: string; transactionId?: string }>;
}

export function btcToSats(btcAmount: string): number {
  const btc = parseFloat(btcAmount);
  return Math.round(btc * 100_000_000);
}

export function formatBtc(sats: number): string {
  return (sats / 100_000_000).toFixed(8);
}
