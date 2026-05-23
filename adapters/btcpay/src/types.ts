export type PaymentStatus = 'pending' | 'confirming' | 'settled' | 'expired' | 'failed';

export interface PaymentRequestBody {
  kernelPaymentId: string;
  amount: number;
  currency: string;
  reference: string;
  expiryMinutes: number;
}

export interface PaymentRequestResponse {
  railPaymentId: string;
  address: string;
  amountBTC: string;
  amountSats: number;
  expiresAt: number;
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

export interface RouterWebhookEvent {
  railName: 'bitcoin';
  railPaymentId: string;
  status: 'settled';
}

export interface StoredPayment {
  kernelPaymentId: string;
  invoiceId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  btcAddress?: string;
  txId?: string;
  createdAt: number;
  expiresAt: number;
  settledAt?: number;
}
