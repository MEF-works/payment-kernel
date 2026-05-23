import { pathToFileURL } from 'url';
import { resolve } from 'path';
import { SovereignConfig } from './types';

let cachedConfig: SovereignConfig | null = null;

export async function loadConfig(configPath?: string): Promise<SovereignConfig> {
  if (cachedConfig) {
    return cachedConfig;
  }

  const filePath = resolve(process.cwd(), configPath ?? process.env.CONFIG_PATH ?? 'sovereign.config.js');
  const module = await import(pathToFileURL(filePath).href);
  const config = (module.default ?? module) as SovereignConfig;

  if (!config.merchant?.name) {
    throw new Error('sovereign.config.js must define merchant.name');
  }

  cachedConfig = config;
  return config;
}

export function getMerchantId(config: SovereignConfig): string {
  return config.merchant.name.toLowerCase().replace(/\s+/g, '-');
}
