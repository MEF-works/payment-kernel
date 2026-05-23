import { getInfo } from './lnd';

export interface HealthResponse {
  healthy: boolean;
  latencyMs: number;
  lastChecked: number;
  reason?: string;
}

export async function checkHealth(): Promise<HealthResponse> {
  const start = Date.now();

  try {
    await getInfo();
    return {
      healthy: true,
      latencyMs: Date.now() - start,
      lastChecked: Date.now(),
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return {
      healthy: false,
      latencyMs: Date.now() - start,
      lastChecked: Date.now(),
      reason: message,
    };
  }
}
