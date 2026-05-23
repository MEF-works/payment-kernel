import { readFileSync } from 'fs';
import { Agent, request as httpsRequest } from 'https';

const LND_TIMEOUT_MS = 10_000;

let cachedAgent: Agent | null = null;

function getAgent(): Agent {
  if (cachedAgent) {
    return cachedAgent;
  }

  const certPath = process.env.LND_TLS_CERT_PATH;
  if (!certPath) {
    throw new Error('LND_TLS_CERT_PATH is not set');
  }

  const ca = readFileSync(certPath);
  cachedAgent = new Agent({ ca, rejectUnauthorized: true });
  return cachedAgent;
}

function getMacaroon(): string {
  return process.env.LND_MACAROON_HEX ?? '';
}

function getBaseUrl(): string {
  return (process.env.LND_REST_URL ?? '').replace(/\/$/, '');
}

export async function lndRequest<T>(
  method: string,
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const url = new URL(`${getBaseUrl()}${path}`);
  const payload = body ? JSON.stringify(body) : undefined;

  return new Promise<T>((resolve, reject) => {
    const req = httpsRequest(
      url,
      {
        method,
        agent: getAgent(),
        headers: {
          'Grpc-Metadata-Macaroon': getMacaroon(),
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
        },
        timeout: LND_TIMEOUT_MS,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`LND ${method} ${path} failed: ${res.statusCode} ${text}`));
            return;
          }
          resolve(text ? (JSON.parse(text) as T) : ({} as T));
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`LND request timed out: ${path}`));
    });

    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

export interface LndInfo {
  identity_pubkey: string;
  synced_to_chain: boolean;
}

export interface LndInvoice {
  r_hash: string;
  payment_request: string;
  value: string;
  state: string;
  creation_date: string;
  settle_date?: string;
  r_preimage?: string;
}

export function rHashToHex(rHashBase64: string): string {
  return Buffer.from(rHashBase64, 'base64').toString('hex');
}

export async function getInfo(): Promise<LndInfo> {
  return lndRequest<LndInfo>('GET', '/v1/getinfo');
}

export async function addInvoice(
  amountSats: number,
  memo: string,
  expirySeconds: number,
): Promise<LndInvoice> {
  return lndRequest<LndInvoice>('POST', '/v1/invoices', {
    value: String(amountSats),
    memo,
    expiry: String(expirySeconds),
  });
}

export async function lookupInvoice(paymentHashHex: string): Promise<LndInvoice> {
  return lndRequest<LndInvoice>('GET', `/v1/invoice/${paymentHashHex}`);
}

export function mapLndState(state: string): import('./types').PaymentStatus {
  switch (state) {
    case 'OPEN':
      return 'pending';
    case 'ACCEPTED':
      return 'confirming';
    case 'SETTLED':
      return 'settled';
    case 'CANCELED':
      return 'failed';
    default:
      return 'pending';
  }
}

export function usdToSats(amountUsd: number): number {
  const rate = Number(process.env.SATS_PER_USD ?? '0');
  if (!rate) {
    throw new Error('SATS_PER_USD is not configured');
  }
  return Math.round(amountUsd * rate);
}
