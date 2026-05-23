import { loadHandlesFromEnv } from './deeplinks';
import { HealthResponse } from './types';

export function checkHealth(): HealthResponse {
  const start = Date.now();
  const handles = loadHandlesFromEnv();
  const healthy = Boolean(handles.cashapp || handles.venmo || handles.zelle);

  return {
    healthy,
    latencyMs: Date.now() - start,
    lastChecked: Date.now(),
    reason: healthy ? undefined : 'No P2P handles configured',
  };
}
