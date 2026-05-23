import Database from 'better-sqlite3';
import {
  KernelError,
  PaymentObject,
  PaymentStatus,
  PaymentUpdate,
  SettlementProof,
  StoredPayment,
} from './types';

interface PaymentRow {
  id: string;
  status: string;
  amount: number;
  currency: string;
  reference: string;
  merchant_id: string;
  created_at: number;
  expires_at: number;
  settled_at: number | null;
  settled_rail: string | null;
  confirming_rail: string | null;
  settlement_proof: string | null;
  rails_data: string;
  rail_payment_ids: string;
}

export class PaymentStateStore {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.initialize();
  }

  private initialize(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL,
        reference TEXT NOT NULL,
        merchant_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        settled_at INTEGER,
        settled_rail TEXT,
        confirming_rail TEXT,
        settlement_proof TEXT,
        rails_data TEXT NOT NULL,
        rail_payment_ids TEXT NOT NULL
      )
    `);
  }

  save(payment: StoredPayment): void {
    const stmt = this.db.prepare(`
      INSERT INTO payments (
        id, status, amount, currency, reference, merchant_id,
        created_at, expires_at, settled_at, settled_rail, confirming_rail,
        settlement_proof, rails_data, rail_payment_ids
      ) VALUES (
        @id, @status, @amount, @currency, @reference, @merchant_id,
        @created_at, @expires_at, @settled_at, @settled_rail, @confirming_rail,
        @settlement_proof, @rails_data, @rail_payment_ids
      )
    `);

    stmt.run({
      id: payment.id,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      reference: payment.reference,
      merchant_id: payment.merchantId,
      created_at: payment.createdAt,
      expires_at: payment.expiresAt,
      settled_at: payment.settledAt ?? null,
      settled_rail: payment.settledRail ?? null,
      confirming_rail: payment.confirmingRail ?? null,
      settlement_proof: payment.settlementProof
        ? JSON.stringify(payment.settlementProof)
        : null,
      rails_data: JSON.stringify(payment.rails),
      rail_payment_ids: JSON.stringify(payment.railPaymentIds),
    });
  }

  get(id: string): StoredPayment {
    const row = this.db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .get(id) as PaymentRow | undefined;

    if (!row) {
      throw new KernelError('PAYMENT_NOT_FOUND', `Payment ${id} not found`, 404);
    }

    return this.rowToPayment(row);
  }

  update(id: string, update: PaymentUpdate): StoredPayment {
    const existing = this.get(id);

    const updated: StoredPayment = {
      ...existing,
      ...update,
    };

    const stmt = this.db.prepare(`
      UPDATE payments SET
        status = @status,
        settled_at = @settled_at,
        settled_rail = @settled_rail,
        confirming_rail = @confirming_rail,
        settlement_proof = @settlement_proof
      WHERE id = @id
    `);

    stmt.run({
      id,
      status: updated.status,
      settled_at: updated.settledAt ?? null,
      settled_rail: updated.settledRail ?? null,
      confirming_rail: updated.confirmingRail ?? null,
      settlement_proof: updated.settlementProof
        ? JSON.stringify(updated.settlementProof)
        : null,
    });

    return updated;
  }

  listActive(): StoredPayment[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM payments WHERE status IN ('pending', 'confirming') ORDER BY created_at ASC`,
      )
      .all() as PaymentRow[];

    return rows.map((row) => this.rowToPayment(row));
  }

  listExpiredPending(now: number): StoredPayment[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM payments WHERE status = 'pending' AND expires_at <= ?`,
      )
      .all(now) as PaymentRow[];

    return rows.map((row) => this.rowToPayment(row));
  }

  close(): void {
    this.db.close();
  }

  private rowToPayment(row: PaymentRow): StoredPayment {
    const payment: PaymentObject = {
      id: row.id,
      status: row.status as PaymentStatus,
      amount: row.amount,
      currency: row.currency,
      reference: row.reference,
      merchantId: row.merchant_id,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      rails: JSON.parse(row.rails_data) as PaymentObject['rails'],
      confirmingRail: row.confirming_rail ?? undefined,
      settledRail: row.settled_rail ?? undefined,
      settledAt: row.settled_at ?? undefined,
      settlementProof: row.settlement_proof
        ? (JSON.parse(row.settlement_proof) as SettlementProof)
        : undefined,
    };

    return {
      ...payment,
      railPaymentIds: JSON.parse(row.rail_payment_ids) as Record<string, string>,
    };
  }
}

export function createStateStore(dbPath: string): PaymentStateStore {
  return new PaymentStateStore(dbPath);
}
