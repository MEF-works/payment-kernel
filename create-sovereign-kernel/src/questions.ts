import inquirer from 'inquirer';
import { isValidDomain, isValidStoreName, isValidWebhookUrl } from './validate';

export interface RailSelection {
  bitcoin: boolean;
  lightning: boolean;
  cashapp: boolean;
  venmo: boolean;
  zelle: boolean;
}

export interface InstallAnswers {
  storeName: string;
  domain: string;
  rails: RailSelection;
  cashappHandle: string;
  venmoHandle: string;
  zelleEmail: string;
  webhookUrl: string;
}

function hasP2P(rails: RailSelection): boolean {
  return rails.cashapp || rails.venmo || rails.zelle;
}

export async function askQuestions(): Promise<InstallAnswers> {
  const { storeName } = await inquirer.prompt<{ storeName: string }>([
    {
      type: 'input',
      name: 'storeName',
      message: 'What is your store name?',
      validate: (value: string) =>
        isValidStoreName(value.trim()) || 'Enter 2-50 characters (letters, numbers, spaces only).',
    },
  ]);

  const { domain } = await inquirer.prompt<{ domain: string }>([
    {
      type: 'input',
      name: 'domain',
      message: 'What is your domain? (e.g. kratomboss.com)',
      validate: (value: string) => {
        const cleaned = value.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
        return isValidDomain(cleaned) || 'Enter a valid domain without http:// or https://.';
      },
      filter: (value: string) => value.trim().replace(/^https?:\/\//, '').replace(/\/$/, ''),
    },
  ]);

  const { selectedRails } = await inquirer.prompt<{ selectedRails: string[] }>([
    {
      type: 'checkbox',
      name: 'selectedRails',
      message: 'Which payment rails do you want to enable?',
      choices: [
        { name: 'Bitcoin (on-chain)', value: 'bitcoin', checked: true },
        { name: 'Lightning Network', value: 'lightning', checked: true },
        { name: 'Cash App P2P', value: 'cashapp', checked: false },
        { name: 'Venmo P2P', value: 'venmo', checked: false },
        { name: 'Zelle P2P', value: 'zelle', checked: false },
      ],
      validate: (value: string[]) =>
        value.length > 0 || 'Select at least one payment rail.',
    },
  ]);

  const rails: RailSelection = {
    bitcoin: selectedRails.includes('bitcoin'),
    lightning: selectedRails.includes('lightning'),
    cashapp: selectedRails.includes('cashapp'),
    venmo: selectedRails.includes('venmo'),
    zelle: selectedRails.includes('zelle'),
  };

  let cashappHandle = '';
  let venmoHandle = '';
  let zelleEmail = '';

  if (hasP2P(rails)) {
    if (rails.cashapp) {
      const answer = await inquirer.prompt<{ cashappHandle: string }>([
        {
          type: 'input',
          name: 'cashappHandle',
          message: 'Your Cash App handle (e.g. $yourbusiness)',
          validate: (value: string) => value.trim().length > 0 || 'Cash App handle is required.',
        },
      ]);
      cashappHandle = answer.cashappHandle.trim();
    }

    if (rails.venmo) {
      const answer = await inquirer.prompt<{ venmoHandle: string }>([
        {
          type: 'input',
          name: 'venmoHandle',
          message: 'Your Venmo handle (e.g. @yourbusiness)',
          validate: (value: string) => value.trim().length > 0 || 'Venmo handle is required.',
        },
      ]);
      venmoHandle = answer.venmoHandle.trim();
    }

    if (rails.zelle) {
      const answer = await inquirer.prompt<{ zelleEmail: string }>([
        {
          type: 'input',
          name: 'zelleEmail',
          message: 'Your Zelle email or phone',
          validate: (value: string) => value.trim().length > 0 || 'Zelle contact is required.',
        },
      ]);
      zelleEmail = answer.zelleEmail.trim();
    }
  }

  const { webhookUrl } = await inquirer.prompt<{ webhookUrl: string }>([
    {
      type: 'input',
      name: 'webhookUrl',
      message: 'Webhook URL for payment notifications? (leave blank to skip for now)',
      validate: (value: string) =>
        isValidWebhookUrl(value.trim()) || 'Enter a valid http:// or https:// URL, or leave blank.',
    },
  ]);

  return {
    storeName: storeName.trim(),
    domain,
    rails,
    cashappHandle,
    venmoHandle,
    zelleEmail,
    webhookUrl: webhookUrl.trim(),
  };
}

export function isP2PEnabled(rails: RailSelection): boolean {
  return hasP2P(rails);
}
