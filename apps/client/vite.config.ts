import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { Features } from "lightningcss";
import * as path from "path";

const envPath = path.resolve(process.cwd(), "..", "..");

export default defineConfig(({ mode }) => {
  const {
    APP_URL,
    FILE_UPLOAD_SIZE_LIMIT,
    FILE_IMPORT_SIZE_LIMIT,
    DRAWIO_URL,
    CLOUD,
    SUBDOMAIN_HOST,
    COLLAB_URL,
    BILLING_TRIAL_DAYS,
    POSTHOG_HOST,
    POSTHOG_KEY,
    AI_VECTOR_DRIVER,
    BETA_PUBLIC_SPACES,
    BETA_BASE_FORMS,
    BETA_HTML_BLOCKS,
    DISABLE_HTML_BLOCKS,
    HTML_BLOCKS_SANDBOX,
    UNSPLASH_ACCESS_KEY,
    DISABLE_LINK_PREVIEWS,
    DISABLE_INVITATION_MESSAGES,
  } = loadEnv(mode, envPath, "");

  return {
    define: {
      "process.env": {
        APP_URL,
        FILE_UPLOAD_SIZE_LIMIT,
        FILE_IMPORT_SIZE_LIMIT,
        DRAWIO_URL,
        CLOUD,
        SUBDOMAIN_HOST,
        COLLAB_URL,
        BILLING_TRIAL_DAYS,
        POSTHOG_HOST,
        POSTHOG_KEY,
        AI_VECTOR_DRIVER,
        BETA_PUBLIC_SPACES,
        BETA_BASE_FORMS,
        BETA_HTML_BLOCKS,
        DISABLE_HTML_BLOCKS,
        HTML_BLOCKS_SANDBOX,
        UNSPLASH_ENABLED: UNSPLASH_ACCESS_KEY?.trim() ? "true" : undefined,
        DISABLE_LINK_PREVIEWS,
        DISABLE_INVITATION_MESSAGES,
      },
      APP_VERSION: JSON.stringify(process.env.npm_package_version),
    },
    plugins: [react()],
    css: {
      // Rewriting :dir() to :lang() breaks mixed-language lists with dir="auto".
      lightningcss: { exclude: Features.DirSelector },
    },
    build: {
      rolldownOptions: {
        output: {
          advancedChunks: {
            groups: [
              {
                name: "vendor-mantine",
                test: /[\\/]node_modules[\\/]@mantine[\\/](?!schedule[\\/])/,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        "@": "/src",
      },
    },
    // the dep scanner skips worker entries, so their deps would trigger a full reload on first use
    optimizeDeps: {
      include: ["papaparse"],
    },
    server: {
      proxy: {
        "/api": {
          target: APP_URL,
          changeOrigin: false,
        },
        "/mcp": { target: APP_URL, changeOrigin: false },
        "/.well-known/oauth-": { target: APP_URL, changeOrigin: false },
        "/socket.io": {
          target: APP_URL,
          ws: true,
          rewriteWsOrigin: true,
        },
        "/collab": {
          target: APP_URL,
          ws: true,
          rewriteWsOrigin: true,
        },
      },
    },
  };
});
