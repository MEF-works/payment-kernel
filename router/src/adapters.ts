import {
  HealthStatus,
  KernelError,
  PaymentParams,
  PaymentStatus,
  RailAdapter,
  RailPaymentRequest,
  RailType,
  SettlementProof,
} from './types';

const ADAPTER_TIMEOUT_MS = 5000;

interface AdapterConfig {
  name: string;
  railType: RailType;
  url: string;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ADAPTER_TIMEOUT_MS);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new KernelError('ADAPTER_TIMEOUT', `Adapter request timed out: ${url}`, 504);
    }
    throw new KernelError(
      'ADAPTER_ERROR',
      `Adapter request failed: ${url}`,
      502,
    );
  } finally {
    clearTimeout(timeout);
  }
}

class HttpRailAdapter implements RailAdapter {
  readonly name: string;
  readonly railType: RailType;
  private readonly baseUrl: string;

  constructor(config: AdapterConfig) {
    this.name = config.name;
    this.railType = config.railType;
    this.baseUrl = config.url.replace(/\/$/, '');
  }

  async health(): Promise<HealthStatus> {
    const start = Date.now();

    try {
      const response = await fetchWithTimeout(`${this.baseUrl}/health`);
      const latencyMs = Date.now() - start;

      if (!response.ok) {
        return {
          healthy: false,
          latencyMs,
          lastChecked: Date.now(),
          reason: `HTTP ${response.status}`,
        };
      }

      const body = (await response.json()) as Partial<HealthStatus>;
      return {
        healthy: body.healthy ?? true,
        latencyMs,
        lastChecked: Date.now(),
        reason: body.reason,
      };
    } catch (error: unknown) {
      const reason =
        error instanceof KernelError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Unknown error';

      return {
        healthy: false,
        latencyMs: Date.now() - start,
        lastChecked: Date.now(),
        reason,
      };
    }
  }

  async createPaymentRequest(params: PaymentParams): Promise<RailPaymentRequest> {
    const response = await fetchWithTimeout(`${this.baseUrl}/payment-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      throw new KernelError(
        'ADAPTER_ERROR',
        `Adapter ${this.name} createPaymentRequest failed: HTTP ${response.status}`,
        502,
      );
    }

    const body = (await response.json()) as RailPaymentRequest;
    return {
      railName: body.railName ?? this.name,
      railPaymentId: body.railPaymentId,
      railType: body.railType ?? this.railType,
      data: body.data,
    };
  }

  async getPaymentStatus(railPaymentId: string): Promise<PaymentStatus> {
    const response = await fetchWithTimeout(
      `${this.baseUrl}/payment/${encodeURIComponent(railPaymentId)}/status`,
    );

    if (!response.ok) {
      throw new KernelError(
        'ADAPTER_ERROR',
        `Adapter ${this.name} getPaymentStatus failed: HTTP ${response.status}`,
        502,
      );
    }

    const body = (await response.json()) as { status: PaymentStatus };
    return body.status;
  }

  async getSettlementProof(railPaymentId: string): Promise<SettlementProof> {
    const response = await fetchWithTimeout(
      `${this.baseUrl}/payment/${encodeURIComponent(railPaymentId)}/proof`,
    );

    if (!response.ok) {
      throw new KernelError(
        'ADAPTER_ERROR',
        `Adapter ${this.name} getSettlementProof failed: HTTP ${response.status}`,
        502,
      );
    }

    return (await response.json()) as SettlementProof;
  }
}

const ADAPTER_ENV_MAP: Array<{ envKey: string; name: string; railType: RailType }> = [
  { envKey: 'ADAPTER_BITCOIN_URL', name: 'bitcoin', railType: 'onchain' },
  { envKey: 'ADAPTER_LIGHTNING_URL', name: 'lightning', railType: 'lightning' },
  { envKey: 'ADAPTER_P2P_URL', name: 'p2p', railType: 'p2p' },
];

export class AdapterRegistry {
  private readonly adapters: Map<string, RailAdapter> = new Map();

  constructor(adapters: RailAdapter[]) {
    for (const adapter of adapters) {
      this.adapters.set(adapter.name, adapter);
    }
  }

  get(name: string): RailAdapter {
    const adapter = this.adapters.get(name);
    if (!adapter) {
      throw new KernelError('RAIL_UNAVAILABLE', `Adapter ${name} not configured`, 404);
    }
    return adapter;
  }

  all(): RailAdapter[] {
    return Array.from(this.adapters.values());
  }

  async getHealthy(): Promise<RailAdapter[]> {
    const results = await Promise.all(
      this.all().map(async (adapter) => ({
        adapter,
        health: await adapter.health(),
      })),
    );

    return results.filter((r) => r.health.healthy).map((r) => r.adapter);
  }
}

export function createAdapterRegistry(): AdapterRegistry {
  const adapters: RailAdapter[] = [];

  for (const { envKey, name, railType } of ADAPTER_ENV_MAP) {
    const url = process.env[envKey];
    if (url) {
      adapters.push(new HttpRailAdapter({ name, railType, url }));
    }
  }

  return new AdapterRegistry(adapters);
}
