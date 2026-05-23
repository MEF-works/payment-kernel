import express, { NextFunction, Request, Response } from 'express';
import { loadConfig, getMerchantId } from './config';
import { verifyEvent } from './events';
import { createPayment, getPayment, getPaymentStatus } from './payments';
import { PaymentRequest } from './types';

const PORT = Number(process.env.PORT ?? 3010);
const ROUTER_URL = process.env.ROUTER_URL ?? 'http://rail-router:3000';
const KERNEL_DOMAIN = process.env.KERNEL_DOMAIN ?? '';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? '';
const API_KEY = process.env.API_KEY ?? '';

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

function requireApiKey(req: Request, res: Response, next: NextFunction): void {
  if (!API_KEY) {
    next();
    return;
  }

  const provided = req.headers['x-api-key'];
  if (provided !== API_KEY) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid API key' });
    return;
  }

  next();
}

async function main(): Promise<void> {
  const config = await loadConfig();
  const merchantId = getMerchantId(config);

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(requireApiKey);

  app.post('/v1/payment', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const payment = await createPayment(
        req.body as PaymentRequest,
        config,
        ROUTER_URL,
        KERNEL_DOMAIN,
        merchantId,
      );
      res.status(201).json(payment);
    } catch (error: unknown) {
      next(error);
    }
  });

  app.get('/v1/payment/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const payment = await getPayment(paramId(req.params.id), ROUTER_URL, KERNEL_DOMAIN);
      res.json(payment);
    } catch (error: unknown) {
      next(error);
    }
  });

  app.get('/v1/payment/:id/status', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = await getPaymentStatus(paramId(req.params.id), ROUTER_URL);
      res.json(status);
    } catch (error: unknown) {
      next(error);
    }
  });

  app.post('/v1/webhook/verify', (req: Request, res: Response) => {
    const signature = (req.headers['sovereign-signature'] as string) ?? '';
    const payload = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const event = verifyEvent(payload, signature, WEBHOOK_SECRET);
    res.json({ valid: event !== null, event: event ?? undefined });
  });

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ healthy: true, service: 'kernel-api' });
  });

  app.get('/dashboard', (_req: Request, res: Response) => {
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Sovereign Kernel</title></head>
<body style="font-family:system-ui,sans-serif;max-width:640px;margin:2rem auto;padding:0 1rem">
  <h1>Sovereign Payment Kernel</h1>
  <p>Status: <strong>running</strong></p>
  <p>API: <code>/v1/payment</code></p>
  <p>Keys: Merchant-controlled</p>
</body>
</html>`);
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : 'Unknown error';
    res.status(500).json({ error: 'INTERNAL_ERROR', message });
  });

  app.listen(PORT, () => {
    console.log(`kernel-api listening on port ${PORT}`);
  });
}

void main();
