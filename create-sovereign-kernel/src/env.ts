import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { MerchantKeypair, generateSecretHex } from './keygen';
import { InstallAnswers } from './questions';

function templatesDir(): string {
  return join(__dirname, '..', 'templates');
}

function applyTemplate(template: string, values: Record<string, string>): string {
  let result = template;
  for (const [key, value] of Object.entries(values)) {
    result = result.replaceAll(`{{${key}}}`, value);
  }
  return result;
}

export interface GeneratedSecrets {
  webhookSecret: string;
  confirmSecret: string;
  apiKey: string;
}

export function generateSecrets(): GeneratedSecrets {
  return {
    webhookSecret: generateSecretHex(),
    confirmSecret: generateSecretHex(),
    apiKey: generateSecretHex(),
  };
}

export function writeEnvFile(
  cwd: string,
  answers: InstallAnswers,
  keypair: MerchantKeypair,
  secrets: GeneratedSecrets,
): string {
  const template = readFileSync(join(templatesDir(), '.env.template'), 'utf8');
  const kernelDomain = `http://localhost:3010`;

  const content = applyTemplate(template, {
    KERNEL_PRIVATE_KEY: keypair.privateKeyHex,
    WEBHOOK_SECRET: secrets.webhookSecret,
    KERNEL_DOMAIN: kernelDomain,
    API_KEY: secrets.apiKey,
    CASHAPP_HANDLE: answers.cashappHandle,
    VENMO_HANDLE: answers.venmoHandle,
    ZELLE_EMAIL: answers.zelleEmail,
    CONFIRM_SECRET: secrets.confirmSecret,
    WEBHOOK_URL: answers.webhookUrl,
  });

  const filePath = join(cwd, '.env');
  writeFileSync(filePath, content, 'utf8');
  return filePath;
}
