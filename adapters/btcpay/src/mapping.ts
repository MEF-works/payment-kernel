import Database from 'better-sqlite3';
import {
  btcToSats,
  createInvoice,
  formatBtc,
  getInvoice,
  getInvoicePayments,
  getOnChainPaymentMethod,
  mapBtcpayStatus,
} from './client';
import {
  PaymentRequestBody,
  PaymentRequestResponse,
  PaymentStatus,
  SettlementProof,
  StoredPayment,
} from './types';

interface PaymentRow {
  kernel_payment_id: string;
  invoice_id: string;
  amount: number;
  currency: string;
  status: string;
  btc_address: string | null;
  tx_id: string | null;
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
      CREATE TABLE IF NOT EXISTS btcpay_payments (
        kernel_payment_id  TEXT PRIMARY KEY,
        invoice_id         TEXT NOT NULL UNIQUE,
        amount             REAL NOT NULL,
        currency           TEXT NOT NULL,
        status             TEXT NOT NULL DEFAULT 'pending',
        btc_address        TEXT,
        tx_id              TEXT,
        created_at         INTEGER NOT NULL,
        expires_at         INTEGER NOT NULL,
        settled_at         INTEGER
      )
    `);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_invoice_id ON btcpay_payments(invoice_id)`);
  }

  async createPayment(request: PaymentRequestBody): Promise<PaymentRequestResponse> {
    const invoice = await createInvoice(
      request.amount,
      request.currency,
      request.reference,
      request.kernelPaymentId,
    );

    const method = await getOnChainPaymentMethod(invoice.id);
    const address = method?.destination ?? '';
    const amountSats = method ? btcToSats(method.amount) : 0;
    const amountBTC = formatBtc(amountSats);
    const expiresAt = invoice.expirationTime * 1000;
    const now = Date.now();

    this.db
      .prepare(
        `INSERT INTO btcpay_payments (
          kernel_payment_id, invoice_id, amount, currency, status,
          btc_address, created_at, expires_at
        ) VALUES (
          @kernel_payment_id, @invoice_id, @amount, @currency, 'pending',
          @btc_address, @created_at, @expires_at
        )`,
      )
      .run({
        kernel_payment_id: request.kernelPaymentId,
        invoice_id: invoice.id,
        amount: request.amount,
        currency: request.currency,
        btc_address: address,
        created_at: now,
        expires_at: expiresAt,
      });

    return {
      railPaymentId: invoice.id,
      address,
      amountBTC,
      amountSats,
      expiresAt,
    };
  }

  getByInvoiceId(invoiceId: string): StoredPayment | null {
    const row = this.db
      .prepare('SELECT * FROM btcpay_payments WHERE invoice_id = ?')
      .get(invoiceId) as PaymentRow | undefined;
    return row ? this.rowToPayment(row) : null;
  }

  getByKernelPaymentId(kernelPaymentId: string): StoredPayment | null {
    const row = this.db
      .prepare('SELECT * FROM btcpay_payments WHERE kernel_payment_id = ?')
      .get(kernelPaymentId) as PaymentRow | undefined;
    return row ? this.rowToPayment(row) : null;
  }

  async getStatus(invoiceId: string): Promise<PaymentStatus> {
    const stored = this.getByInvoiceId(invoiceId);
    if (!stored) {
      return 'failed';
    }

    if (stored.status === 'settled') {
      return 'settled';
    }

    const invoice = await getInvoice(invoiceId);
    const status = mapBtcpayStatus(invoice.status);

    if (status !== stored.status) {
      this.updateStatus(invoiceId, status);
    }

    return status;
  }

  async getProof(invoiceId: string): Promise<SettlementProof | null> {
    const stored = this.getByInvoiceId(invoiceId);
    if (!stored || stored.status !== 'settled') {
      return null;
    }

    const payments = await getInvoicePayments(invoiceId);
    const txId = payments[0]?.transactionId ?? stored.txId;

    return {
      paymentId: stored.kernelPaymentId,
      railUsed: 'bitcoin',
      amount: stored.amount,
      currency: stored.currency,
      settledAt: stored.settledAt ?? Date.now(),
      railTxId: txId,
      signature: '',
    };
  }

  markSettled(invoiceId: string, txId?: string): StoredPayment | null {
    const stored = this.getByInvoiceId(invoiceId);
    if (!stored) {
      return null;
    }

    if (stored.status === 'settled') {
      return stored;
    }

    const settledAt = Date.now();
    this.db
      .prepare(
        `UPDATE btcpay_payments SET
          status = 'settled', settled_at = @settled_at, tx_id = @tx_id
         WHERE invoice_id = @invoice_id`,
      )
      .run({
        invoice_id: invoiceId,
        settled_at: settledAt,
        tx_id: txId ?? null,
      });

    return this.getByInvoiceId(invoiceId);
  }

  private updateStatus(invoiceId: string, status: PaymentStatus): void {
    this.db
      .prepare('UPDATE btcpay_payments SET status = ? WHERE invoice_id = ?')
      .run(status, invoiceId);
  }

  close(): void {
    this.db.close();
  }

  private rowToPayment(row: PaymentRow): StoredPayment {
    return {
      kernelPaymentId: row.kernel_payment_id,
      invoiceId: row.invoice_id,
      amount: row.amount,
      currency: row.currency,
      status: row.status as PaymentStatus,
      btcAddress: row.btc_address ?? undefined,
      txId: row.tx_id ?? undefined,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      settledAt: row.settled_at ?? undefined,
    };
  }
}

export function createMappingStore(dbPath: string): MappingStore {
  return new MappingStore(dbPath);
}
