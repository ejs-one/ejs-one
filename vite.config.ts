import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

/**
 * Fail the build when a VITE_ variable cannot work at runtime.
 *
 * Values that come from .env files are dotenv-parsed, so surrounding quotes are
 * stripped. Values injected by a host (Vercel, CI) are not: process.env is passed
 * through verbatim. Setting VITE_SUPABASE_URL to "https://…" with the quotes
 * included therefore builds cleanly, ships fine, and then throws
 * "Invalid supabaseUrl" at module scope in the browser — a blank page with a 200
 * on every URL, which is very hard to diagnose from the outside. This turns that
 * into a build error that names the variable.
 */
function validateEnv(mode: string, envDir: string): Plugin {
  return {
    name: "validate-supabase-env",
    apply: "build",
    configResolved() {
      const env = loadEnv(mode, envDir, "VITE_");
      const problems: string[] = [];

      const required = (name: string) => {
        const raw = env[name];
        if (raw === undefined || raw.trim() === "") {
          problems.push(`${name} is not set`);
          return null;
        }
        if (/^["'].*["']$/.test(raw.trim())) {
          problems.push(
            `${name} has surrounding quote characters baked into the value: ${JSON.stringify(
              raw,
            )} - set it without the quotes`,
          );
          return null;
        }
        return raw.trim();
      };

      const url = required("VITE_SUPABASE_URL");
      if (url !== null) {
        let parsed: URL | null = null;
        try {
          parsed = new URL(url);
        } catch {
          /* reported below */
        }
        if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
          problems.push(`VITE_SUPABASE_URL is not a valid http(s) URL: ${JSON.stringify(url)}`);
        }
      }

      required("VITE_SUPABASE_PUBLISHABLE_KEY");

      if (problems.length > 0) {
        throw new Error(
          `Refusing to build: Supabase environment is not usable.\n  - ${problems.join(
            "\n  - ",
          )}\nThe app would load and then render a blank page.`,
        );
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  // Served under a sub-path (e.g. /register) so it shares an origin — and
  // therefore one auth session — with Sunnydale One. Defaults to "/" for the
  // standalone/preview deploys.
  base: process.env.VITE_BASE_PATH || "/",
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    validateEnv(mode, path.resolve(__dirname)),
  ].filter(Boolean) as Plugin[],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
