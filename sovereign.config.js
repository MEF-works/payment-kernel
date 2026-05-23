/** @type {import('./kernel-api/src/types').SovereignConfig} */
export default {
  merchant: {
    name: 'Kratom Boss',
    domain: 'kratomboss.com',
    currency: 'USD',
  },

  rails: {
    bitcoin: { enabled: true },
    lightning: { enabled: true },
    p2p: { enabled: true },
    stablecoin: { enabled: false },
  },

  compliance: {
    merchantType: 'kratom_retailer',
    autoScan: true,
    scanSchedule: 'weekly',
  },

  webhooks: {
    onPaymentSettled: process.env.WEBHOOK_URL,
    secret: process.env.WEBHOOK_SECRET,
  },
};
