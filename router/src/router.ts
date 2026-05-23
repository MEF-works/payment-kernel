import { randomUUID } from 'crypto';
import { AdapterRegistry } from './adapters';
import { PollingManager } from './polling';
import { signSettlementProof } from './settlement';
import { PaymentStateStore } from './state';
import { fireWebhook } from './webhooks';
import {
  KernelError,
  PaymentObject,
  PaymentRails,
  PaymentRequest,
  PaymentStatusResponse,
  RailAdapter,
  RailPaymentRequest,
  RailPreference,
  StoredPayment,
} from './types';

export class PaymentRouter {
  private polling: PollingManager | null = null;

  constructor(
    private readonly state: PaymentStateStore,
    private readonly adapters: AdapterRegistry,
  ) {}

  setPollingManager(polling: PollingManager): void {
    this.polling = polling;
  }

  async createPayment(request: PaymentRequest): Promise<PaymentObject> {
    this.validateRequest(request);

    const healthyAdapters = await this.adapters.getHealthy();

    if (healthyAdapters.length === 0) {
      throw new KernelError('NO_RAILS_AVAILABLE', 'No healthy payment rails available', 503);
    }

    const selectedAdapters = selectRails(
      healthyAdapters,
      request.railPreference ?? 'auto',
      request.amount,
      request.currency,
    );

    const expiryMinutes = request.expiryMinutes ?? 30;
    const paymentId = randomUUID();
    const params = {
      amount: request.amount,
      currency: request.currency,
      reference: request.reference,
      expiryMinutes,
      kernelPaymentId: paymentId,
    };

    const railRequests = await Promise.all(
      selectedAdapters.map((adapter) => adapter.createPaymentRequest(params)),
    );

    const payment = buildPaymentObject(request, railRequests, expiryMinutes, paymentId);
    this.state.save(payment);
    this.polling?.watch(payment.id);

    return toPaymentObject(payment);
  }

  async handleConfirmation(paymentId: string, railName: string): Promise<void> {
    const payment = this.state.get(paymentId);

    if (payment.status !== 'pending' && payment.status !== 'confirming') {
      return;
    }

    this.state.update(paymentId, {
      status: 'confirming',
      confirmingRail: railName,
    });

    const railPaymentId = payment.railPaymentIds[railName];
    if (!railPaymentId) {
      throw new KernelError(
        'INTERNAL_ERROR',
        `No rail payment ID for rail ${railName}`,
        500,
      );
    }

    const adapter = this.adapters.get(railName);
    const proof = await adapter.getSettlementProof(railPaymentId);

    const signedProof = signSettlementProof({
      paymentId,
      railUsed: railName,
      amount: payment.amount,
      currency: payment.currency,
      settledAt: proof.settledAt ?? Date.now(),
      railTxId: proof.railTxId,
    });

    this.state.update(paymentId, {
      status: 'settled',
      settledRail: railName,
      settledAt: Date.now(),
      settlementProof: signedProof,
    });

    this.polling?.unwatch(paymentId);

    const settled = this.state.get(paymentId);
    await fireWebhook('payment.settled', toPaymentObject(settled));
  }

  getPayment(id: string): PaymentObject {
    return toPaymentObject(this.state.get(id));
  }

  getPaymentStatus(id: string): PaymentStatusResponse {
    const payment = this.state.get(id);
    return {
      id: payment.id,
      status: payment.status,
      settledRail: payment.settledRail,
      settledAt: payment.settledAt,
    };
  }

  async handleAdapterWebhook(
    paymentId: string,
    railName: string,
    status: string,
  ): Promise<void> {
    if (status === 'settled') {
      await this.handleConfirmation(paymentId, railName);
      return;
    }

    if (status === 'confirming') {
      const payment = this.state.get(paymentId);
      if (payment.status === 'pending') {
        this.state.update(paymentId, {
          status: 'confirming',
          confirmingRail: railName,
        });
      }
      return;
    }

    if (status === 'failed') {
      this.state.update(paymentId, { status: 'failed' });
      this.polling?.unwatch(paymentId);
      return;
    }

    if (status === 'expired') {
      this.state.update(paymentId, { status: 'expired' });
      this.polling?.unwatch(paymentId);
    }
  }

  private validateRequest(request: PaymentRequest): void {
    if (!request.amount || request.amount <= 0) {
      throw new KernelError('INVALID_REQUEST', 'Amount must be greater than zero', 400);
    }
    if (!request.reference) {
      throw new KernelError('INVALID_REQUEST', 'Reference is required', 400);
    }
    if (!request.merchantId) {
      throw new KernelError('INVALID_REQUEST', 'Merchant ID is required', 400);
    }
  }
}

function selectRails(
  healthyAdapters: RailAdapter[],
  preference: RailPreference,
  amount: number,
  currency: string,
): RailAdapter[] {
  if (preference !== 'auto') {
    const adapter = healthyAdapters.find((a) => a.name === preference);
    if (!adapter) {
      throw new KernelError(
        'RAIL_UNAVAILABLE',
        `Requested rail '${preference}' is not available`,
        503,
      );
    }
    return [adapter];
  }

  const sorted = [...healthyAdapters];

  if (currency === 'USD' && amount < 10) {
    sorted.sort((a, b) => railPriority(a.name, 'lightning') - railPriority(b.name, 'lightning'));
  } else if (currency === 'USD' && amount > 1000) {
    sorted.sort((a, b) => railPriority(a.name, 'bitcoin') - railPriority(b.name, 'bitcoin'));
  }

  return sorted;
}

function railPriority(name: string, preferred: string): number {
  if (name === preferred) return 0;
  return 1;
}

function buildPaymentObject(
  request: PaymentRequest,
  railRequests: RailPaymentRequest[],
  expiryMinutes: number,
  paymentId: string,
): StoredPayment {
  const now = Date.now();
  const rails: PaymentRails = {};
  const railPaymentIds: Record<string, string> = {};

  for (const railRequest of railRequests) {
    railPaymentIds[railRequest.railName] = railRequest.railPaymentId;
    mergeRailData(rails, railRequest);
  }

  return {
    id: paymentId,
    status: 'pending',
    amount: request.amount,
    currency: request.currency,
    reference: request.reference,
    merchantId: request.merchantId,
    createdAt: now,
    expiresAt: now + expiryMinutes * 60 * 1000,
    rails,
    railPaymentIds,
  };
}

function mergeRailData(rails: PaymentRails, railRequest: RailPaymentRequest): void {
  const { railName, data } = railRequest;

  switch (railName) {
    case 'bitcoin':
      rails.bitcoin = {
        address: String(data.address ?? ''),
        amountBTC: String(data.amountBTC ?? ''),
        amountSats: Number(data.amountSats ?? 0),
      };
      break;
    case 'lightning':
      rails.lightning = {
        invoice: String(data.invoice ?? ''),
        amountSats: Number(data.amountSats ?? 0),
      };
      break;
    case 'cashapp':
      rails.cashapp = {
        handle: String(data.handle ?? ''),
        amount: Number(data.amount ?? 0),
        deeplink: String(data.deeplink ?? ''),
        pollToken: String(data.pollToken ?? ''),
      };
      break;
    case 'venmo':
      rails.venmo = {
        handle: String(data.handle ?? ''),
        amount: Number(data.amount ?? 0),
        deeplink: String(data.deeplink ?? ''),
        pollToken: String(data.pollToken ?? ''),
      };
      break;
    case 'zelle':
      rails.zelle = {
        handle: String(data.handle ?? ''),
        amount: Number(data.amount ?? 0),
      };
      break;
    case 'p2p': {
      const cashapp = data.cashapp as Record<string, unknown> | undefined;
      const venmo = data.venmo as Record<string, unknown> | undefined;
      const zelle = data.zelle as Record<string, unknown> | undefined;
      if (cashapp) {
        rails.cashapp = {
          handle: String(cashapp.handle ?? ''),
          amount: Number(cashapp.amount ?? 0),
          deeplink: String(cashapp.deeplink ?? ''),
          pollToken: String(cashapp.pollToken ?? ''),
        };
      }
      if (venmo) {
        rails.venmo = {
          handle: String(venmo.handle ?? ''),
          amount: Number(venmo.amount ?? 0),
          deeplink: String(venmo.deeplink ?? ''),
          pollToken: String(venmo.pollToken ?? ''),
        };
      }
      if (zelle) {
        rails.zelle = {
          handle: String(zelle.handle ?? ''),
          amount: Number(zelle.amount ?? 0),
        };
      }
      break;
    }
    default:
      break;
  }
}

function toPaymentObject(stored: StoredPayment): PaymentObject {
  const { railPaymentIds: _railPaymentIds, ...payment } = stored;
  return payment;
}

export { selectRails, buildPaymentObject, toPaymentObject };
