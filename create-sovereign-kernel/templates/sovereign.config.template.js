/** @type {import('sovereign-kernel').SovereignConfig} */
export default {
  merchant: {
    name: "{{STORE_NAME}}",
    domain: "{{DOMAIN}}",
    currency: "USD",
  },

  rails: {
    bitcoin: {
      enabled: {{BITCOIN_ENABLED}},
    },
    lightning: {
      enabled: {{LIGHTNING_ENABLED}},
    },
    p2p: {
      enabled: {{P2P_ENABLED}},
      handles: {
        cashapp: "{{CASHAPP_HANDLE}}",
        venmo: "{{VENMO_HANDLE}}",
        zelle: "{{ZELLE_EMAIL}}",
      },
    },
    stablecoin: {
      enabled: false,
    },
  },

  compliance: {
    merchantType: "general",
    autoScan: false,
  },

  settlement: {
    bitcoin: process.env.MERCHANT_XPUB || null,
  },

  webhooks: {
    onPaymentSettled: "{{WEBHOOK_URL}}",
    secret: process.env.WEBHOOK_SECRET,
  },
};
