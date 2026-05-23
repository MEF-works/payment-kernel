import express, { NextFunction, Request, Response } from 'express';
import { checkHealth } from './health';
import { createMappingStore, MappingStore } from './mapping';
import { PaymentRequestBody } from './types';

const PORT = Number(process.env.PORT ?? 3003);
const DB_PATH = process.env.DB_PATH ?? './lightning.db';

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

function log(level: string, msg: string, data: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...data }));
}

function createApp(store: MappingStore): express.Express {
  const app = express();
  app.use(express.json());

  app.get('/health', async (_req: Request, res: Response) => {
    res.json(await checkHealth());
  });

  app.post('/payment-request', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as PaymentRequestBody;
      const response = await store.createPayment(body);
      res.status(201).json({
        railName: 'lightning',
        railPaymentId: response.railPaymentId,
        railType: 'lightning',
        data: {
          invoice: response.invoice,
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

  app.get('/payment/:id/proof', (req: Request, res: Response, next: NextFunction) => {
    try {
      const proof = store.getProof(paramId(req.params.id));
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
    log('info', 'Lightning adapter listening', { port: PORT });
  });

  const shutdown = (): void => {
    store.close();
    server.close();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
