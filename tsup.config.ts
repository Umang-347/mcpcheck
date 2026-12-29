import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/cli.ts", "src/index.ts"],
  format: ["esm"],
  target: "node18",
  platform: "node",
  dts: { entry: { index: "src/index.ts" } },
  clean: true,
  splitting: false,
  sourcemap: false,
});
