import { createHash, randomBytes } from 'crypto';
import * as ed from '@noble/ed25519';
import { writeFileSync } from 'fs';
import { join } from 'path';

ed.etc.sha512Sync = (...messages: Uint8Array[]): Uint8Array => {
  const hash = createHash('sha512');
  for (const message of messages) {
    hash.update(message);
  }
  return new Uint8Array(hash.digest());
};

export interface MerchantKeypair {
  privateKeyHex: string;
  publicKeyHex: string;
}

export interface SovereignKeysFile {
  merchantName: string;
  domain: string;
  privateKey: string;
  publicKey: string;
  generatedAt: string;
  warning: string;
}

export async function generateMerchantKeypair(): Promise<MerchantKeypair> {
  const privateKey = ed.utils.randomPrivateKey();
  const publicKey = await ed.getPublicKeyAsync(privateKey);

  return {
    privateKeyHex: Buffer.from(privateKey).toString('hex'),
    publicKeyHex: Buffer.from(publicKey).toString('hex'),
  };
}

export function generateSecretHex(): string {
  return randomBytes(32).toString('hex');
}

export function writeSovereignKeys(
  cwd: string,
  merchantName: string,
  domain: string,
  keypair: MerchantKeypair,
): string {
  const filePath = join(cwd, 'sovereign-keys.json');
  const payload: SovereignKeysFile = {
    merchantName,
    domain,
    privateKey: keypair.privateKeyHex,
    publicKey: keypair.publicKeyHex,
    generatedAt: new Date().toISOString(),
    warning: 'Never share your private key. Back this file up securely.',
  };

  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return filePath;
}
