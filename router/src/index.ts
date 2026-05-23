import express, { NextFunction, Request, Response } from 'express';
import { createAdapterRegistry } from './adapters';
import { PollingManager } from './polling';
import { PaymentRouter } from './router';
import { createStateStore } from './state';
import { AdapterWebhookEvent, KernelError, PaymentRequest } from './types';

const PORT = Number(process.env.PORT ?? 3000);
const STATE_DB_PATH = process.env.STATE_DB_PATH ?? './data/payments.db';

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

function main(): void {
  const state = createStateStore(STATE_DB_PATH);
  const adapters = createAdapterRegistry();
  const router = new PaymentRouter(state, adapters);
  const polling = new PollingManager(state, adapters, router);

  router.setPollingManager(polling);
  polling.start();

  const app = express();
  app.use(express.json());

  app.post('/payment', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const payment = await router.createPayment(req.body as PaymentRequest);
      res.status(201).json(payment);
    } catch (error: unknown) {
      next(error);
    }
  });

  app.get('/payment/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const payment = router.getPayment(paramId(req.params.id));
      res.json(payment);
    } catch (error: unknown) {
      next(error);
    }
  });

  app.get('/payment/:id/status', (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = router.getPaymentStatus(paramId(req.params.id));
      res.json(status);
    } catch (error: unknown) {
      next(error);
    }
  });

  app.post(
    '/payment/:id/webhook',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const event = req.body as AdapterWebhookEvent;
        await router.handleAdapterWebhook(
          paramId(req.params.id),
          event.railName,
          event.status,
        );
        res.status(200).json({ received: true });
      } catch (error: unknown) {
        next(error);
      }
    },
  );

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ healthy: true, service: 'router' });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof KernelError) {
      res.status(error.statusCode).json({
        error: error.code,
        message: error.message,
      });
      return;
    }

    console.error('Unhandled error:', error);
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  });

  const server = app.listen(PORT, () => {
    console.log(`Sovereign Payment Kernel router listening on port ${PORT}`);
  });

  const shutdown = (): void => {
    polling.stop();
    state.close();
    server.close();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
