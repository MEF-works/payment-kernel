import { createHmac, timingSafeEqual } from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import { checkHealth } from './health';
import { createMappingStore, MappingStore } from './mapping';
import { PaymentRequestBody, RouterWebhookEvent } from './types';

const PORT = Number(process.env.PORT ?? 3002);
const DB_PATH = process.env.DB_PATH ?? './btcpay.db';
const ROUTER_URL = process.env.ROUTER_URL ?? '';
const BTCPAY_WEBHOOK_SECRET = process.env.BTCPAY_WEBHOOK_SECRET ?? '';
const ROUTER_TIMEOUT_MS = 10_000;

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

function log(level: string, msg: string, data: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...data }));
}

function verifyBtcpaySignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
  if (!BTCPAY_WEBHOOK_SECRET || !signatureHeader) {
    return false;
  }

  const expected = createHmac('sha256', BTCPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
  const provided = signatureHeader.replace(/^sha256=/, '');

  try {
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
  } catch {
    return false;
  }
}

async function forwardToRouter(kernelPaymentId: string, event: RouterWebhookEvent): Promise<void> {
  if (!ROUTER_URL) {
    return;
  }

  const url = `${ROUTER_URL.replace(/\/$/, '')}/payment/${kernelPaymentId}/webhook`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ROUTER_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event),
        signal: controller.signal,
      });

      if (response.ok) {
        return;
      }

      log('warn', 'Router webhook rejected', { kernelPaymentId, status: response.status, attempt: attempt + 1 });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      log('warn', 'Router webhook failed', { kernelPaymentId, attempt: attempt + 1, error: message });
    } finally {
      clearTimeout(timeout);
    }
  }
}

function createApp(store: MappingStore): express.Express {
  const app = express();

  app.get('/health', async (_req: Request, res: Response) => {
    res.json(await checkHealth());
  });

  app.post(
    '/webhook',
    express.raw({ type: 'application/json' }),
    async (req: Request, res: Response) => {
      const rawBody = req.body as Buffer;
      const signature = req.headers['btcpay-sig'] as string | undefined;

      if (!verifyBtcpaySignature(rawBody, signature)) {
        log('warn', 'BTCPay webhook HMAC verification failed', {
          hasSignature: Boolean(signature),
        });
        res.status(200).send('ok');
        return;
      }

      try {
        const event = JSON.parse(rawBody.toString('utf8')) as {
          type?: string;
          invoiceId?: string;
        };

        if (event.type === 'InvoiceSettled' && event.invoiceId) {
          const payment = store.getByInvoiceId(event.invoiceId);
          if (payment && payment.status !== 'settled') {
            const settled = store.markSettled(event.invoiceId);
            if (settled) {
              await forwardToRouter(settled.kernelPaymentId, {
                railName: 'bitcoin',
                railPaymentId: event.invoiceId,
                status: 'settled',
              });
              log('info', 'Invoice settled via webhook', { invoiceId: event.invoiceId });
            }
          }
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        log('error', 'BTCPay webhook processing error', { error: message });
      }

      res.status(200).send('ok');
    },
  );

  app.use(express.json());

  app.post('/payment-request', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as PaymentRequestBody;
      const response = await store.createPayment(body);
      res.status(201).json({
        railName: 'bitcoin',
        railPaymentId: response.railPaymentId,
        railType: 'onchain',
        data: {
          address: response.address,
          amountBTC: response.amountBTC,
          amountSats: response.amountSats,
          expiresAt: response.expiresAt,
        },
      });
    } catch (error: unknown) {
      next(error);
    }
  });

  app.get('/payment/:id/status', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = await store.getStatus(paramId(req.params.id));
      res.json({ status });
    } catch (error: unknown) {
      next(error);
    }
  });

  app.get('/payment/:id/proof', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const proof = await store.getProof(paramId(req.params.id));
      if (!proof) {
        res.status(404).json({ error: 'NOT_SETTLED' });
        return;
      }
      res.json(proof);
    } catch (error: unknown) {
      next(error);
    }
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : 'Unknown error';
    log('error', 'Unhandled error', { error: message });
    res.status(500).json({ error: 'INTERNAL_ERROR', message });
  });

  return app;
}

function main(): void {
  const store = createMappingStore(DB_PATH);
  const app = createApp(store);

  const server = app.listen(PORT, () => {
    log('info', 'BTCPay adapter listening', { port: PORT });
  });

  const shutdown = (): void => {
    store.close();
    server.close();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
