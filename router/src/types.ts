export type RailType = 'onchain' | 'lightning' | 'p2p' | 'stablecoin';

export type PaymentStatus =
  | 'pending'
  | 'confirming'
  | 'settled'
  | 'expired'
  | 'failed';

export type Currency = 'USD' | 'BTC' | 'SATS';

export type RailPreference = 'auto' | 'bitcoin' | 'lightning' | 'p2p';

export interface PaymentRequest {
  amount: number;
  currency: Currency;
  reference: string;
  merchantId: string;
  railPreference?: RailPreference;
  expiryMinutes?: number;
}

export interface SettlementProof {
  paymentId: string;
  railUsed: string;
  amount: number;
  currency: string;
  settledAt: number;
  railTxId?: string;
  signature: string;
}

export interface HealthStatus {
  healthy: boolean;
  latencyMs?: number;
  lastChecked: number;
  reason?: string;
}

export interface PaymentParams {
  amount: number;
  currency: Currency;
  reference: string;
  expiryMinutes: number;
  kernelPaymentId: string;
}

export interface RailPaymentRequest {
  railName: string;
  railPaymentId: string;
  railType: RailType;
  data: Record<string, unknown>;
}

export interface RailAdapter {
  name: string;
  railType: RailType;
  health(): Promise<HealthStatus>;
  createPaymentRequest(params: PaymentParams): Promise<RailPaymentRequest>;
  getPaymentStatus(railPaymentId: string): Promise<PaymentStatus>;
  getSettlementProof(railPaymentId: string): Promise<SettlementProof>;
}

export interface PaymentRails {
  bitcoin?: {
    address: string;
    amountBTC: string;
    amountSats: number;
  };
  lightning?: {
    invoice: string;
    amountSats: number;
  };
  cashapp?: {
    handle: string;
    amount: number;
    deeplink: string;
    pollToken: string;
  };
  venmo?: {
    handle: string;
    amount: number;
    deeplink: string;
    pollToken: string;
  };
  zelle?: {
    handle: string;
    amount: number;
  };
}

export interface PaymentObject {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  reference: string;
  merchantId: string;
  createdAt: number;
  expiresAt: number;
  rails: PaymentRails;
  confirmingRail?: string;
  settledRail?: string;
  settledAt?: number;
  settlementProof?: SettlementProof;
}

export interface StoredPayment extends PaymentObject {
  railPaymentIds: Record<string, string>;
}

export interface PaymentStatusResponse {
  id: string;
  status: PaymentStatus;
  settledRail?: string;
  settledAt?: number;
}

export interface AdapterWebhookEvent {
  railName: string;
  railPaymentId: string;
  status: PaymentStatus;
}

export type KernelErrorCode =
  | 'NO_RAILS_AVAILABLE'
  | 'RAIL_UNAVAILABLE'
  | 'PAYMENT_NOT_FOUND'
  | 'INVALID_REQUEST'
  | 'ADAPTER_TIMEOUT'
  | 'ADAPTER_ERROR'
  | 'SETTLEMENT_FAILED'
  | 'INTERNAL_ERROR';

export class KernelError extends Error {
  readonly code: KernelErrorCode;
  readonly statusCode: number;

  constructor(code: KernelErrorCode, message: string, statusCode: number = 400) {
    super(message);
    this.name = 'KernelError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface PaymentUpdate {
  status?: PaymentStatus;
  confirmingRail?: string;
  settledRail?: string;
  settledAt?: number;
  settlementProof?: SettlementProof;
}

export interface WebhookPayload {
  event: string;
  payment: PaymentObject;
  timestamp: number;
}
