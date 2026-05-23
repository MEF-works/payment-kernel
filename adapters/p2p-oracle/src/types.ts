export type PaymentStatus = 'pending' | 'confirming' | 'settled' | 'expired' | 'failed';

export type P2PPlatform = 'cashapp' | 'venmo' | 'zelle';

export interface P2PPaymentRequest {
  kernelPaymentId: string;
  amount: number;
  currency: string;
  reference: string;
  expiryMinutes: number;
}

export interface P2PPaymentResponse {
  railPaymentId: string;
  rails: {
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
  };
  pollToken: string;
  expiresAt: number;
}

export interface AdapterWebhookEvent {
  railName: 'p2p';
  railPaymentId: string;
  status: 'settled';
  confirmedVia?: P2PPlatform;
}

export interface EmailBotConfirmation {
  reference: string;
  amount: number;
  platform: string;
  rawEmail?: string;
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

export interface HealthResponse {
  healthy: boolean;
  latencyMs: number;
  lastChecked: number;
  reason?: string;
}

export interface StoredPayment {
  kernelPaymentId: string;
  reference: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  confirmedVia?: P2PPlatform;
  createdAt: number;
  expiresAt: number;
  settledAt?: number;
  pollToken: string;
}
