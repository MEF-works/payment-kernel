import { P2PPlatform } from './types';

export interface MerchantHandles {
  cashapp?: string;
  venmo?: string;
  zelle?: string;
}

export interface PlatformRail {
  handle: string;
  amount: number;
  deeplink?: string;
}

export function loadHandlesFromEnv(): MerchantHandles {
  return {
    cashapp: process.env.CASHAPP_HANDLE || undefined,
    venmo: process.env.VENMO_HANDLE || undefined,
    zelle: process.env.ZELLE_EMAIL || undefined,
  };
}

export function buildCashAppDeeplink(handle: string, amount: number): string {
  const cleanHandle = handle.replace(/^\$/, '');
  return `cashapp://cash.app/pay/${encodeURIComponent(cleanHandle)}?amount=${amount.toFixed(2)}&currency=USD`;
}

export function buildVenmoDeeplink(handle: string, amount: number, reference: string): string {
  const cleanHandle = handle.replace(/^@/, '');
  const note = encodeURIComponent(`Order-${reference}`);
  return `venmo://paycharge?txn=pay&recipients=${encodeURIComponent(cleanHandle)}&amount=${amount.toFixed(2)}&note=${note}`;
}

export function buildRails(
  handles: MerchantHandles,
  amount: number,
  reference: string,
): {
  cashapp?: PlatformRail;
  venmo?: PlatformRail;
  zelle?: PlatformRail;
} {
  const rails: {
    cashapp?: PlatformRail;
    venmo?: PlatformRail;
    zelle?: PlatformRail;
  } = {};

  if (handles.cashapp) {
    rails.cashapp = {
      handle: handles.cashapp,
      amount,
      deeplink: buildCashAppDeeplink(handles.cashapp, amount),
    };
  }

  if (handles.venmo) {
    rails.venmo = {
      handle: handles.venmo,
      amount,
      deeplink: buildVenmoDeeplink(handles.venmo, amount, reference),
    };
  }

  if (handles.zelle) {
    rails.zelle = {
      handle: handles.zelle,
      amount,
    };
  }

  return rails;
}

export function normalizePlatform(platform: string): P2PPlatform | null {
  const value = platform.toLowerCase();
  if (value === 'cashapp' || value === 'cash app') return 'cashapp';
  if (value === 'venmo') return 'venmo';
  if (value === 'zelle') return 'zelle';
  return null;
}
