import Database from 'better-sqlite3';
import { randomBytes } from 'crypto';
import { buildRails, loadHandlesFromEnv } from './deeplinks';
import {
  EmailBotConfirmation,
  P2PPaymentRequest,
  P2PPaymentResponse,
  P2PPlatform,
  PaymentStatus,
  SettlementProof,
  StoredPayment,
} from './types';

interface PaymentRow {
  kernel_payment_id: string;
  reference: string;
  amount: number;
  currency: string;
  status: string;
  confirmed_via: string | null;
  created_at: number;
  expires_at: number;
  settled_at: number | null;
  poll_token: string;
}

export class MappingStore {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.initialize();
  }

  private initialize(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS p2p_payments (
        kernel_payment_id TEXT PRIMARY KEY,
        reference         TEXT NOT NULL,
        amount            REAL NOT NULL,
        currency          TEXT NOT NULL,
        status            TEXT NOT NULL DEFAULT 'pending',
        confirmed_via     TEXT,
        created_at        INTEGER NOT NULL,
        expires_at        INTEGER NOT NULL,
        settled_at        INTEGER,
        poll_token        TEXT NOT NULL
      )
    `);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_reference ON p2p_payments(reference)`);
  }

  createPayment(request: P2PPaymentRequest): P2PPaymentResponse {
    const handles = loadHandlesFromEnv();
    const rails = buildRails(handles, request.amount, request.reference);
    const now = Date.now();
    const pollToken = randomBytes(16).toString('hex');
    const expiresAt = now + request.expiryMinutes * 60 * 1000;

    this.db
      .prepare(
        `INSERT INTO p2p_payments (
          kernel_payment_id, reference, amount, currency, status,
          created_at, expires_at, poll_token
        ) VALUES (
          @kernel_payment_id, @reference, @amount, @currency, 'pending',
          @created_at, @expires_at, @poll_token
        )`,
      )
      .run({
        kernel_payment_id: request.kernelPaymentId,
        reference: request.reference,
        amount: request.amount,
        currency: request.currency,
        created_at: now,
        expires_at: expiresAt,
        poll_token: pollToken,
      });

    return {
      railPaymentId: request.kernelPaymentId,
      rails: rails as P2PPaymentResponse['rails'],
      pollToken,
      expiresAt,
    };
  }

  getByKernelPaymentId(kernelPaymentId: string): StoredPayment | null {
    const row = this.db
      .prepare('SELECT * FROM p2p_payments WHERE kernel_payment_id = ?')
      .get(kernelPaymentId) as PaymentRow | undefined;

    return row ? this.rowToPayment(row) : null;
  }

  findByReference(reference: string): StoredPayment | null {
    const row = this.db
      .prepare(
        `SELECT * FROM p2p_payments
         WHERE reference = ?
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get(reference) as PaymentRow | undefined;

    return row ? this.rowToPayment(row) : null;
  }

  getStatus(kernelPaymentId: string): PaymentStatus {
    const payment = this.getByKernelPaymentId(kernelPaymentId);
    if (!payment) {
      return 'failed';
    }

    if (payment.status === 'pending' && Date.now() >= payment.expiresAt) {
      this.markExpired(kernelPaymentId);
      return 'expired';
    }

    return payment.status;
  }

  getProof(kernelPaymentId: string): SettlementProof | null {
    const payment = this.getByKernelPaymentId(kernelPaymentId);
    if (!payment || payment.status !== 'settled' || !payment.settledAt) {
      return null;
    }

    return {
      paymentId: payment.kernelPaymentId,
      railUsed: 'p2p',
      amount: payment.amount,
      currency: payment.currency,
      settledAt: payment.settledAt,
      railTxId: payment.confirmedVia,
      signature: '',
    };
  }

  confirmPayment(
    confirmation: EmailBotConfirmation,
    confirmedVia: P2PPlatform | null,
  ): {
    outcome: 'settled' | 'unknown' | 'expired' | 'duplicate' | 'amount_mismatch';
    payment?: StoredPayment;
  } {
    const payment = this.findByReference(confirmation.reference);

    if (!payment) {
      return { outcome: 'unknown' };
    }

    if (payment.status === 'settled') {
      return { outcome: 'duplicate', payment };
    }

    if (Date.now() >= payment.expiresAt) {
      this.markExpired(payment.kernelPaymentId);
      return { outcome: 'expired', payment };
    }

    if (Math.abs(payment.amount - confirmation.amount) >= 0.01) {
      return { outcome: 'amount_mismatch', payment };
    }

    const settledAt = Date.now();
    this.db
      .prepare(
        `UPDATE p2p_payments SET
          status = 'settled',
          confirmed_via = @confirmed_via,
          settled_at = @settled_at
         WHERE kernel_payment_id = @kernel_payment_id`,
      )
      .run({
        kernel_payment_id: payment.kernelPaymentId,
        confirmed_via: confirmedVia,
        settled_at: settledAt,
      });

    const settled = this.getByKernelPaymentId(payment.kernelPaymentId);
    return { outcome: 'settled', payment: settled ?? undefined };
  }

  private markExpired(kernelPaymentId: string): void {
    this.db
      .prepare(`UPDATE p2p_payments SET status = 'expired' WHERE kernel_payment_id = ?`)
      .run(kernelPaymentId);
  }

  close(): void {
    this.db.close();
  }

  private rowToPayment(row: PaymentRow): StoredPayment {
    return {
      kernelPaymentId: row.kernel_payment_id,
      reference: row.reference,
      amount: row.amount,
      currency: row.currency,
      status: row.status as PaymentStatus,
      confirmedVia: (row.confirmed_via as P2PPlatform | null) ?? undefined,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      settledAt: row.settled_at ?? undefined,
      pollToken: row.poll_token,
    };
  }
}

export function createMappingStore(dbPath: string): MappingStore {
  return new MappingStore(dbPath);
}
