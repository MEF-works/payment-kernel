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
  invoice: string;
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

export interface StoredPayment {
  kernelPaymentId: string;
  paymentHash: string;
  bolt11: string;
  amountSats: number;
  status: PaymentStatus;
  preimage?: string;
  createdAt: number;
  expiresAt: number;
  settledAt?: number;
}
