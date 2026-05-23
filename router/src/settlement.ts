import { createPrivateKey, sign } from 'crypto';
import { KernelError, SettlementProof } from './types';

export function signSettlementProof(proof: Omit<SettlementProof, 'signature'>): SettlementProof {
  const privateKeyRaw = process.env.KERNEL_PRIVATE_KEY;

  if (!privateKeyRaw) {
    throw new KernelError(
      'INTERNAL_ERROR',
      'KERNEL_PRIVATE_KEY environment variable is not set',
      500,
    );
  }

  const payload = JSON.stringify({
    paymentId: proof.paymentId,
    railUsed: proof.railUsed,
    amount: proof.amount,
    currency: proof.currency,
    settledAt: proof.settledAt,
    railTxId: proof.railTxId ?? null,
  });

  const signature = signProofPayload(payload, privateKeyRaw);

  return {
    ...proof,
    signature,
  };
}

function signProofPayload(payload: string, privateKeyRaw: string): string {
  try {
    const keyBytes = decodePrivateKey(privateKeyRaw);
    const privateKey = createPrivateKey({
      key: Buffer.concat([
        Buffer.from('302e020100300506032b657004220420', 'hex'),
        keyBytes,
      ]),
      format: 'der',
      type: 'pkcs8',
    });

    const signature = sign(null, Buffer.from(payload, 'utf8'), privateKey);
    return signature.toString('base64');
  } catch {
    throw new KernelError('SETTLEMENT_FAILED', 'Failed to sign settlement proof', 500);
  }
}

function decodePrivateKey(raw: string): Buffer {
  if (raw.startsWith('base64:')) {
    return Buffer.from(raw.slice(7), 'base64');
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return Buffer.from(raw, 'base64');
}
