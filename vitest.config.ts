import { defineConfig } from "vitest/config";

export default defineConfig({
  // Vite otherwise discovers the engine-owned root tsconfig.json, whose
  // "extends" points at temp/tsconfig.cocos.json and is absent before the
  // Editor starts. Keep transformation independent from that transient file.
  esbuild: {
    tsconfigRaw: JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        useDefineForClassFields: true,
      },
    }),
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    passWithNoTests: false,
    restoreMocks: true,
  },
});
