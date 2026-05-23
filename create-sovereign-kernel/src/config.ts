import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { InstallAnswers, isP2PEnabled } from './questions';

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

export function writeSovereignConfig(cwd: string, answers: InstallAnswers): string {
  const template = readFileSync(
    join(templatesDir(), 'sovereign.config.template.js'),
    'utf8',
  );

  const content = applyTemplate(template, {
    STORE_NAME: answers.storeName,
    DOMAIN: answers.domain,
    BITCOIN_ENABLED: String(answers.rails.bitcoin),
    LIGHTNING_ENABLED: String(answers.rails.lightning),
    P2P_ENABLED: String(isP2PEnabled(answers.rails)),
    CASHAPP_HANDLE: answers.cashappHandle,
    VENMO_HANDLE: answers.venmoHandle,
    ZELLE_EMAIL: answers.zelleEmail,
    WEBHOOK_URL: answers.webhookUrl,
  });

  const filePath = join(cwd, 'sovereign.config.js');
  writeFileSync(filePath, content, 'utf8');
  return filePath;
}
