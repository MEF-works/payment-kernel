import { promises as dns } from 'dns';
import { InstallAnswers } from './questions';

const DOMAIN_REGEX = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

export function isValidDomain(domain: string): boolean {
  return DOMAIN_REGEX.test(domain);
}

export function isValidStoreName(name: string): boolean {
  return /^[a-zA-Z0-9 ]{2,50}$/.test(name);
}

export function isValidWebhookUrl(url: string): boolean {
  if (!url) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function validateDomainDns(domain: string): Promise<boolean> {
  try {
    await dns.resolve(domain);
    return true;
  } catch {
    try {
      await dns.resolve4(domain);
      return true;
    } catch {
      return false;
    }
  }
}

export function validateRailCredentials(answers: InstallAnswers): string[] {
  const warnings: string[] = [];

  if (answers.rails.bitcoin) {
    warnings.push('Add BTCPAY_URL, BTCPAY_STORE_ID, and BTCPAY_API_KEY to .env before accepting Bitcoin payments.');
  }

  if (answers.rails.lightning) {
    warnings.push('Add LND_REST_URL and LND_MACAROON_HEX to .env, and mount tls.cert at LND_CERT_DIR.');
  }

  if (answers.rails.cashapp || answers.rails.venmo || answers.rails.zelle) {
    warnings.push('Add IMAP_HOST, IMAP_USER, and IMAP_PASSWORD to .env for P2P email confirmation.');
  }

  return warnings;
}
