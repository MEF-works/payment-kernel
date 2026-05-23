import express, { NextFunction, Request, Response } from 'express';
import { normalizePlatform } from './deeplinks';
import { checkHealth } from './health';
import { createMappingStore, MappingStore } from './mapping';
import {
  AdapterWebhookEvent,
  EmailBotConfirmation,
  P2PPaymentRequest,
} from './types';

const PORT = Number(process.env.PORT ?? 3001);
const DB_PATH = process.env.DB_PATH ?? './p2p-oracle.db';
const ROUTER_URL = process.env.ROUTER_URL ?? '';
const CONFIRM_SECRET = process.env.CONFIRM_SECRET ?? '';
const ROUTER_TIMEOUT_MS = 5000;

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

function log(level: string, msg: string, data: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...data }));
}

async function forwardToRouter(event: AdapterWebhookEvent): Promise<void> {
  if (!ROUTER_URL) {
    log('warn', 'ROUTER_URL not set — skipping router webhook');
    return;
  }

  const url = `${ROUTER_URL.replace(/\/$/, '')}/payment/${event.railPaymentId}/webhook`;
  const body = JSON.stringify(event);

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ROUTER_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
      });

      if (response.ok) {
        return;
      }

      log('warn', 'Router webhook rejected', {
        paymentId: event.railPaymentId,
        status: response.status,
        attempt: attempt + 1,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      log('warn', 'Router webhook failed', {
        paymentId: event.railPaymentId,
        attempt: attempt + 1,
        error: message,
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

function validateConfirmAuth(req: Request): boolean {
  if (!CONFIRM_SECRET) {
    return false;
  }

  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return token === CONFIRM_SECRET;
}

function createApp(store: MappingStore): express.Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json(checkHealth());
  });

  app.post('/payment-request', (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as P2PPaymentRequest;
      if (!body.kernelPaymentId || !body.reference || !body.amount) {
        res.status(400).json({ error: 'INVALID_REQUEST', message: 'Missing required fields' });
        return;
      }

      const response = store.createPayment(body);
      res.status(201).json({
        railName: 'p2p',
        railPaymentId: response.railPaymentId,
        railType: 'p2p',
        data: {
          ...response.rails,
          pollToken: response.pollToken,
          expiresAt: response.expiresAt,
        },
      });
    } catch (error: unknown) {
      next(error);
    }
  });

  app.get('/payment/:id/status', (req: Request, res: Response) => {
    const status = store.getStatus(paramId(req.params.id));
    res.json({ status });
  });

  app.get('/payment/:id/proof', (req: Request, res: Response) => {
    const proof = store.getProof(paramId(req.params.id));
    if (!proof) {
      res.status(404).json({ error: 'NOT_SETTLED', message: 'Payment is not settled' });
      return;
    }
    res.json(proof);
  });

  app.post('/confirm', async (req: Request, res: Response) => {
    if (!validateConfirmAuth(req)) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid confirm secret' });
      return;
    }

    const confirmation = req.body as EmailBotConfirmation;
    const confirmedVia = normalizePlatform(confirmation.platform ?? '');

    const result = store.confirmPayment(confirmation, confirmedVia);

    if (result.outcome === 'unknown') {
      log('warn', 'Unknown reference on /confirm', {
        reference: confirmation.reference,
        amount: confirmation.amount,
        platform: confirmation.platform,
      });
      res.json({ received: true });
      return;
    }

    if (result.outcome === 'expired') {
      log('warn', 'Expired payment confirmation attempt', {
        reference: confirmation.reference,
        kernelPaymentId: result.payment?.kernelPaymentId,
      });
      res.json({ received: true });
      return;
    }

    if (result.outcome === 'amount_mismatch') {
      log('warn', 'Amount mismatch on /confirm', {
        reference: confirmation.reference,
        expected: result.payment?.amount,
        received: confirmation.amount,
      });
      res.json({ received: true });
      return;
    }

    if (result.outcome === 'duplicate') {
      res.json({ received: true });
      return;
    }

    if (result.outcome === 'settled' && result.payment) {
      log('info', 'Payment confirmed via email bot', {
        reference: confirmation.reference,
        kernelPaymentId: result.payment.kernelPaymentId,
        confirmedVia,
      });

      const event: AdapterWebhookEvent = {
        railName: 'p2p',
        railPaymentId: result.payment.kernelPaymentId,
        status: 'settled',
        confirmedVia: confirmedVia ?? undefined,
      };

      await forwardToRouter(event);
    }

    res.json({ received: true });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : 'Unknown error';
    log('error', 'Unhandled error', { error: message });
    res.status(500).json({ error: 'INTERNAL_ERROR', message: 'An unexpected error occurred' });
  });

  return app;
}

function main(): void {
  const store = createMappingStore(DB_PATH);
  const app = createApp(store);

  const server = app.listen(PORT, () => {
    log('info', 'P2P oracle adapter listening', { port: PORT });
  });

  const shutdown = (): void => {
    store.close();
    server.close();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
