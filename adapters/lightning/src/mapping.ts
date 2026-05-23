import Database from 'better-sqlite3';
import {
  addInvoice,
  lookupInvoice,
  mapLndState,
  rHashToHex,
  usdToSats,
} from './lnd';
import {
  PaymentRequestBody,
  PaymentRequestResponse,
  PaymentStatus,
  SettlementProof,
  StoredPayment,
} from './types';

interface PaymentRow {
  kernel_payment_id: string;
  payment_hash: string;
  bolt11: string;
  amount_sats: number;
  status: string;
  preimage: string | null;
  created_at: number;
  expires_at: number;
  settled_at: number | null;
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
      CREATE TABLE IF NOT EXISTS lightning_payments (
        kernel_payment_id  TEXT PRIMARY KEY,
        payment_hash       TEXT NOT NULL UNIQUE,
        bolt11             TEXT NOT NULL,
        amount_sats        INTEGER NOT NULL,
        status             TEXT NOT NULL DEFAULT 'pending',
        preimage           TEXT,
        created_at         INTEGER NOT NULL,
        expires_at         INTEGER NOT NULL,
        settled_at         INTEGER
      )
    `);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_payment_hash ON lightning_payments(payment_hash)`);
  }

  async createPayment(request: PaymentRequestBody): Promise<PaymentRequestResponse> {
    const amountSats =
      request.currency === 'SATS'
        ? Math.round(request.amount)
        : request.currency === 'BTC'
          ? Math.round(request.amount * 100_000_000)
          : usdToSats(request.amount);

    const expirySeconds = request.expiryMinutes * 60;
    const invoice = await addInvoice(amountSats, request.reference, expirySeconds);
    const paymentHash = rHashToHex(invoice.r_hash);
    const now = Date.now();
    const expiresAt = now + request.expiryMinutes * 60 * 1000;

    this.db
      .prepare(
        `INSERT INTO lightning_payments (
          kernel_payment_id, payment_hash, bolt11, amount_sats, status,
          created_at, expires_at
        ) VALUES (
          @kernel_payment_id, @payment_hash, @bolt11, @amount_sats, 'pending',
          @created_at, @expires_at
        )`,
      )
      .run({
        kernel_payment_id: request.kernelPaymentId,
        payment_hash: paymentHash,
        bolt11: invoice.payment_request,
        amount_sats: amountSats,
        created_at: now,
        expires_at: expiresAt,
      });

    return {
      railPaymentId: paymentHash,
      invoice: invoice.payment_request,
      amountSats,
      expiresAt,
    };
  }

  getByPaymentHash(paymentHash: string): StoredPayment | null {
    const row = this.db
      .prepare('SELECT * FROM lightning_payments WHERE payment_hash = ?')
      .get(paymentHash) as PaymentRow | undefined;
    return row ? this.rowToPayment(row) : null;
  }

  async getStatus(paymentHash: string): Promise<PaymentStatus> {
    const stored = this.getByPaymentHash(paymentHash);
    if (!stored) {
      return 'failed';
    }

    if (stored.status === 'settled') {
      return 'settled';
    }

    if (Date.now() >= stored.expiresAt) {
      const invoice = await lookupInvoice(paymentHash);
      if (invoice.state === 'OPEN') {
        this.updateStatus(paymentHash, 'expired');
        return 'expired';
      }
    }

    const invoice = await lookupInvoice(paymentHash);
    let status = mapLndState(invoice.state);

    if (status === 'pending' && Date.now() >= stored.expiresAt) {
      status = 'expired';
    }

    if (invoice.state === 'SETTLED' && invoice.r_preimage) {
      this.markSettled(paymentHash, Buffer.from(invoice.r_preimage, 'base64').toString('hex'));
      return 'settled';
    }

    if (status !== stored.status) {
      this.updateStatus(paymentHash, status);
    }

    return status;
  }

  getProof(paymentHash: string): SettlementProof | null {
    const stored = this.getByPaymentHash(paymentHash);
    if (!stored || stored.status !== 'settled') {
      return null;
    }

    return {
      paymentId: stored.kernelPaymentId,
      railUsed: 'lightning',
      amount: stored.amountSats,
      currency: 'SATS',
      settledAt: stored.settledAt ?? Date.now(),
      railTxId: stored.preimage,
      signature: '',
    };
  }

  markSettled(paymentHash: string, preimage: string): StoredPayment | null {
    const stored = this.getByPaymentHash(paymentHash);
    if (!stored) {
      return null;
    }

    if (stored.status === 'settled') {
      return stored;
    }

    this.db
      .prepare(
        `UPDATE lightning_payments SET
          status = 'settled', settled_at = @settled_at, preimage = @preimage
         WHERE payment_hash = @payment_hash`,
      )
      .run({
        payment_hash: paymentHash,
        settled_at: Date.now(),
        preimage,
      });

    return this.getByPaymentHash(paymentHash);
  }

  private updateStatus(paymentHash: string, status: PaymentStatus): void {
    this.db
      .prepare('UPDATE lightning_payments SET status = ? WHERE payment_hash = ?')
      .run(status, paymentHash);
  }

  close(): void {
    this.db.close();
  }

  private rowToPayment(row: PaymentRow): StoredPayment {
    return {
      kernelPaymentId: row.kernel_payment_id,
      paymentHash: row.payment_hash,
      bolt11: row.bolt11,
      amountSats: row.amount_sats,
      status: row.status as PaymentStatus,
      preimage: row.preimage ?? undefined,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      settledAt: row.settled_at ?? undefined,
    };
  }
}

export function createMappingStore(dbPath: string): MappingStore {
  return new MappingStore(dbPath);
}
