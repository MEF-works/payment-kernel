import { checkBtcpayHealth } from './client';

export interface HealthResponse {
  healthy: boolean;
  latencyMs: number;
  lastChecked: number;
  reason?: string;
}

export async function checkHealth(): Promise<HealthResponse> {
  const start = Date.now();
  const result = await checkBtcpayHealth();

  return {
    healthy: result.healthy,
    latencyMs: Date.now() - start,
    lastChecked: Date.now(),
    reason: result.reason,
  };
}
