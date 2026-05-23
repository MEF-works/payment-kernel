import chalk from 'chalk';
import { RailSelection } from './questions';
import { printLine } from './output';

export interface ServiceCheck {
  name: string;
  url: string;
  required: boolean;
}

const MAX_ATTEMPTS = 30;
const RETRY_DELAY_MS = 2000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildServiceChecks(rails: RailSelection): ServiceCheck[] {
  const checks: ServiceCheck[] = [
    { name: 'kernel-api', url: 'http://localhost:3010/health', required: true },
    { name: 'rail-router', url: 'http://localhost:3000/health', required: true },
  ];

  if (rails.bitcoin) {
    checks.push({ name: 'btcpay-adapter', url: 'http://localhost:3002/health', required: false });
  }

  if (rails.lightning) {
    checks.push({ name: 'lightning-adapter', url: 'http://localhost:3003/health', required: false });
  }

  const p2pEnabled = rails.cashapp || rails.venmo || rails.zelle;
  if (p2pEnabled) {
    checks.push({ name: 'p2p-oracle', url: 'http://localhost:3001/health', required: false });
  }

  return checks;
}

async function checkOnce(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) {
      return false;
    }

    const body = (await response.json()) as { healthy?: boolean };
    return body.healthy !== false;
  } catch {
    return false;
  }
}

export async function runHealthChecks(rails: RailSelection): Promise<Map<string, boolean>> {
  const services = buildServiceChecks(rails);
  const results = new Map<string, boolean>();

  for (const service of services) {
    printLine(`⠸ ${service.name}  waiting...`);

    let healthy = false;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      healthy = await checkOnce(service.url);
      if (healthy) {
        break;
      }
      await sleep(RETRY_DELAY_MS);
    }

    results.set(service.name, healthy);

    if (healthy) {
      printLine(chalk.green(`  ✓ ${service.name.padEnd(16)} healthy`));
    } else {
      printLine(chalk.red(`  ✗ ${service.name.padEnd(16)} unhealthy`));
      printLine(`    Run 'docker compose logs ${service.name}' to debug`);
    }
  }

  return results;
}
