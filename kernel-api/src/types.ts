export type PaymentStatus = 'pending' | 'confirming' | 'settled' | 'expired' | 'failed';

export type RailPreference = 'auto' | 'bitcoin' | 'lightning' | 'p2p';

export interface PaymentRequest {
  amount: number;
  currency: string;
  reference: string;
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

export interface PublicPaymentRails {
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
  };
  venmo?: {
    handle: string;
    amount: number;
    deeplink: string;
  };
  zelle?: {
    handle: string;
    amount: number;
  };
}

export interface PublicPaymentObject {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  reference: string;
  createdAt: number;
  expiresAt: number;
  pollUrl: string;
  rails: PublicPaymentRails;
  settledRail?: string;
  settledAt?: number;
  settlementProof?: SettlementProof;
}

export interface PaymentStatusResponse {
  id: string;
  status: PaymentStatus;
  settledRail?: string;
  settledAt?: number;
}

export type KernelEvent =
  | { type: 'payment.settled'; data: PublicPaymentObject }
  | { type: 'payment.expired'; data: { id: string; reference: string } }
  | { type: 'payment.failed'; data: { id: string; reference: string; reason: string } };

export interface SovereignConfig {
  merchant: {
    name: string;
    domain: string;
    currency: string;
  };
  rails?: Record<string, { enabled?: boolean }>;
  webhooks?: {
    onPaymentSettled?: string;
    secret?: string;
  };
}
