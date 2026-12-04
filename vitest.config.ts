import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: [
      "src/**/*.{test,spec}.{ts,tsx}",
      // The Sunnydale One monorepo lives inside this repo but has no test runner of
      // its own. Running the shared package's tests from here keeps the post-login
      // routing covered by the CI that already exists, with no second toolchain.
      "sunnydale-one/packages/shared/src/**/*.{test,spec}.ts",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@sunnydaleone/shared": path.resolve(__dirname, "./sunnydale-one/packages/shared/src/index.ts"),
    },
  },
});
