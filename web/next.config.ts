import type { NextConfig } from "next";

const headers = [
  { key: "x-content-type-options", value: "nosniff" },
  { key: "referrer-policy", value: "no-referrer" },
  { key: "x-frame-options", value: "DENY" },
];

export default {
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  headers: async () => [{ source: "/(.*)", headers }],
} satisfies NextConfig;
