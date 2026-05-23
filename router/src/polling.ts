import { AdapterRegistry } from './adapters';
import { PaymentRouter } from './router';
import { PaymentStateStore } from './state';

const POLL_INTERVAL_MS = 5000;

export class PollingManager {
  private readonly watchers: Map<string, NodeJS.Timeout> = new Map();
  private expiryInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly state: PaymentStateStore,
    private readonly adapters: AdapterRegistry,
    private readonly router: PaymentRouter,
  ) {}

  start(): void {
    for (const payment of this.state.listActive()) {
      this.watch(payment.id);
    }

    this.expiryInterval = setInterval(() => {
      void this.checkExpired();
    }, POLL_INTERVAL_MS);
  }

  stop(): void {
    for (const timer of this.watchers.values()) {
      clearInterval(timer);
    }
    this.watchers.clear();

    if (this.expiryInterval) {
      clearInterval(this.expiryInterval);
      this.expiryInterval = null;
    }
  }

  watch(paymentId: string): void {
    if (this.watchers.has(paymentId)) {
      return;
    }

    const timer = setInterval(() => {
      void this.pollPayment(paymentId);
    }, POLL_INTERVAL_MS);

    this.watchers.set(paymentId, timer);
  }

  unwatch(paymentId: string): void {
    const timer = this.watchers.get(paymentId);
    if (timer) {
      clearInterval(timer);
      this.watchers.delete(paymentId);
    }
  }

  private async pollPayment(paymentId: string): Promise<void> {
    try {
      const payment = this.state.get(paymentId);

      if (payment.status !== 'pending' && payment.status !== 'confirming') {
        this.unwatch(paymentId);
        return;
      }

      if (Date.now() >= payment.expiresAt && payment.status === 'pending') {
        this.state.update(paymentId, { status: 'expired' });
        this.unwatch(paymentId);
        return;
      }

      for (const [railName, railPaymentId] of Object.entries(payment.railPaymentIds)) {
        try {
          const adapter = this.adapters.get(railName);
          const status = await adapter.getPaymentStatus(railPaymentId);

          if (status === 'confirming' && payment.status === 'pending') {
            this.state.update(paymentId, {
              status: 'confirming',
              confirmingRail: railName,
            });
          }

          if (status === 'settled') {
            await this.router.handleConfirmation(paymentId, railName);
            return;
          }

          if (status === 'failed') {
            this.state.update(paymentId, { status: 'failed' });
            this.unwatch(paymentId);
            return;
          }

          if (status === 'expired') {
            this.state.update(paymentId, { status: 'expired' });
            this.unwatch(paymentId);
            return;
          }
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : 'Unknown error';
          console.error(
            `Polling error for payment ${paymentId} on rail ${railName}: ${message}`,
          );
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`Polling error for payment ${paymentId}: ${message}`);
    }
  }

  private checkExpired(): void {
    const now = Date.now();
    const expired = this.state.listExpiredPending(now);

    for (const payment of expired) {
      this.state.update(payment.id, { status: 'expired' });
      this.unwatch(payment.id);
    }
  }
}
