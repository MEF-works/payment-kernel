#!/usr/bin/env node

import { createServer } from 'net';
import execa from 'execa';
import chalk from 'chalk';
import {
  generateMerchantKeypair,
  generateSecretHex,
  writeSovereignKeys,
} from './keygen';
import { writeSovereignConfig } from './config';
import { writeEnvFile } from './env';
import { findDockerComposeDir, startDockerStack } from './docker';
import { runHealthChecks } from './health';
import { askQuestions, InstallAnswers } from './questions';
import {
  printError,
  printHeader,
  printLine,
  printSuccess,
  printWarning,
} from './output';
import {
  validateDomainDns,
  validateRailCredentials,
} from './validate';

const REQUIRED_NODE_MAJOR = 18;
const KERNEL_API_PORT = 3010;

async function checkNodeVersion(): Promise<void> {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < REQUIRED_NODE_MAJOR) {
    printError(
      'Node.js version too old',
      `This installer requires Node.js ${REQUIRED_NODE_MAJOR} or newer.`,
      `Install Node.js ${REQUIRED_NODE_MAJOR}+ from https://nodejs.org and run this command again.`,
    );
  }
}

async function checkDockerRunning(): Promise<void> {
  try {
    await execa('docker', ['info'], { stdio: 'pipe' });
  } catch {
    printError(
      'Docker is not running',
      'The Docker daemon is not responding.',
      'Start Docker Desktop and run this command again.',
    );
  }
}

async function checkDockerCompose(): Promise<void> {
  try {
    await execa('docker', ['compose', 'version'], { stdio: 'pipe' });
  } catch {
    printError(
      'Docker Compose is not available',
      'docker compose (v2) was not found on your system.',
      'Install Docker Desktop with Compose v2, then run this command again.',
    );
  }
}

function checkPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '127.0.0.1');
  });
}

async function checkPrerequisites(): Promise<void> {
  await checkNodeVersion();
  await checkDockerRunning();
  await checkDockerCompose();

  const portFree = await checkPortAvailable(KERNEL_API_PORT);
  if (!portFree) {
    printError(
      `Port ${KERNEL_API_PORT} is already in use`,
      'kernel-api needs port 3010 to serve the public API.',
      'Stop the process using port 3010, or run docker compose down, then try again.',
    );
  }
}

function printKeyBackupWarning(keysPath: string): void {
  printWarning(`Your merchant keys have been generated.
     These keys sign every settlement proof.
     Back them up now.

     Saving to: ${keysPath}`);
}

function printSuccessOutput(answers: InstallAnswers, apiKey: string): void {
  const checklist: string[] = [];

  if (answers.rails.bitcoin) {
    checklist.push('  □  Add your BTCPay credentials to .env');
    checklist.push('     BTCPAY_URL, BTCPAY_STORE_ID, BTCPAY_API_KEY');
  }

  if (answers.rails.lightning) {
    checklist.push('  □  Add your LND credentials to .env');
    checklist.push('     LND_REST_URL, LND_MACAROON_HEX');
    checklist.push('     Mount tls.cert at LND_CERT_DIR');
  }

  if (answers.rails.cashapp || answers.rails.venmo || answers.rails.zelle) {
    checklist.push('  □  Add your IMAP credentials to .env');
    checklist.push('     IMAP_HOST, IMAP_USER, IMAP_PASSWORD');
  }

  checklist.push('  □  Back up sovereign-keys.json');
  checklist.push('     These keys sign every settlement proof.');
  checklist.push('     Losing them means losing proof of settlement.');
  checklist.push("  □  Run 'docker compose restart' after updating .env");

  console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

${chalk.green('✓ Sovereign Payment Kernel is running.')}
  Nobody can shut it down but you.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Dashboard      http://localhost:3010/dashboard
API            http://localhost:3010/v1
API Key        ${apiKey}

First payment:

  curl -X POST http://localhost:3010/v1/payment \\
    -H 'Content-Type: application/json' \\
    -H 'X-API-Key: ${apiKey}' \\
    -d '{
      "amount": 1.00,
      "currency": "USD",
      "reference": "TEST-001"
    }'

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Before going live:

${checklist.join('\n')}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Docs    https://sovereignstack.pro/kernel/docs
`);
}

async function run(): Promise<void> {
  printHeader();

  await checkPrerequisites();
  printSuccess('Prerequisites OK');

  const answers = await askQuestions();

  const dnsOk = await validateDomainDns(answers.domain);
  if (!dnsOk) {
    printWarning(
      'Domain did not resolve — you can still install and configure DNS after.',
    );
  }

  const railWarnings = validateRailCredentials(answers);
  for (const warning of railWarnings) {
    printLine(warning);
  }

  const keypair = await generateMerchantKeypair();
  const secrets = {
    webhookSecret: generateSecretHex(),
    confirmSecret: generateSecretHex(),
    apiKey: generateSecretHex(),
  };
  const cwd = process.cwd();

  const keysPath = writeSovereignKeys(cwd, answers.storeName, answers.domain, keypair);
  printKeyBackupWarning(keysPath);

  writeSovereignConfig(cwd, answers);
  printSuccess('Wrote sovereign.config.js');

  writeEnvFile(cwd, answers, keypair, secrets);
  printSuccess('Wrote .env');

  const composeDir = findDockerComposeDir(cwd);
  await startDockerStack(composeDir);

  printLine('\n  Running health checks...\n');
  await runHealthChecks(answers.rails);

  printSuccessOutput(answers, secrets.apiKey);
}

run().catch(() => {
  printError(
    'Installation failed',
    'An unexpected error occurred during setup.',
    'Check Docker is running, then run create-sovereign-kernel again.',
  );
});
