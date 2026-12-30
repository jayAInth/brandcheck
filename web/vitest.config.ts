import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    alias: { "server-only": new URL("./test/empty.ts", import.meta.url).pathname },
  },
});
