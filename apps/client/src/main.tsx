// Mantine CSS sits in @layer mantine, so the app's unlayered styles win over it.
import "@mantine/core/styles.layer.css";
import "@mantine/spotlight/styles.layer.css";
import "@mantine/notifications/styles.layer.css";
import '@mantine/dates/styles.layer.css';
import "@/styles/a11y-overrides.css";

import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import { mantineCssResolver, theme } from "@/theme";
import { MantineProvider } from "@mantine/core";
import { BrowserRouter } from "react-router-dom";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import "./i18n";
import { PostHogProvider } from "posthog-js/react";
import {
  getPostHogHost,
  getPostHogKey,
  isCloud,
  isPostHogEnabled,
} from "@/lib/config.ts";
import { installChunkLoadRecovery } from "@/lib/chunk-load-recovery.ts";
import { AppErrorBoundary } from "@/components/ui/app-error-boundary.tsx";
import posthog from "posthog-js";
import { DatesLocaleProvider } from "@/components/dates-locale-provider";
import { docmostModalsProviderProps } from "@/theme/modals-provider";
import { docmostNotificationsProps, keepErrorsOpen } from "@/theme/notifications";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnMount: false,
      refetchOnWindowFocus: false,
      retry: false,
      staleTime: 5 * 60 * 1000,
    },
  },
});

if (isCloud() && isPostHogEnabled) {
  posthog.init(getPostHogKey(), {
    api_host: getPostHogHost(),
    defaults: "2025-05-24",
    disable_session_recording: true,
    capture_pageleave: false,
  });
}

installChunkLoadRecovery();
keepErrorsOpen();

if (/^win/i.test(navigator.platform)) {
  document.documentElement.dataset.platform = "windows";
}

const container = document.getElementById("root") as HTMLElement;
const root = (container as any).__reactRoot ??= ReactDOM.createRoot(container);

root.render(
  <BrowserRouter>
    <MantineProvider theme={theme} cssVariablesResolver={mantineCssResolver}>
      <DatesLocaleProvider>
        <ModalsProvider {...docmostModalsProviderProps}>
          <QueryClientProvider client={queryClient}>
            <Notifications position="bottom-center" limit={3} zIndex={10000} {...docmostNotificationsProps} />
            <HelmetProvider>
              <PostHogProvider client={posthog}>
                <AppErrorBoundary>
                  <App />
                </AppErrorBoundary>
              </PostHogProvider>
            </HelmetProvider>
          </QueryClientProvider>
        </ModalsProvider>
      </DatesLocaleProvider>
    </MantineProvider>
  </BrowserRouter>,
);
