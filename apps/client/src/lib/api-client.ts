import axios, { AxiosInstance } from "axios";
import APP_ROUTE from "@/lib/app-route.ts";
import { isCloud } from "@/lib/config.ts";

const api: AxiosInstance = axios.create({
  baseURL: "/api",
  withCredentials: true,
});

api.interceptors.response.use(
  (response) => {
    // we need the response headers for these endpoints
    const exemptEndpoints = [
      "/api/pages/export",
      "/api/spaces/export",
      "/api/docx-export",
      "/api/bases/export-csv",
      "/api/attachments/diagram-draft",
    ];
    if (response.request.responseURL) {
      const path = new URL(response.request.responseURL)?.pathname;
      if (path && exemptEndpoints.includes(path)) {
        return response;
      }
    }

    return response.data;
  },
  async (error) => {
    const data = error.response?.data;
    if (data instanceof Blob && data.type.includes("json")) {
      try {
        error.response.data = JSON.parse(await data.text());
      } catch {
        // not json, keep the blob
      }
    }

    if (error.response) {
      switch (error.response.status) {
        case 401: {
          const url = new URL(error.request.responseURL)?.pathname;
          if (url === "/api/auth/collab-token") return;
          if (window.location.pathname.startsWith("/share/")) return;
          // public docs and forms probe authed endpoints; reject without the login redirect
          if (
            window.location.pathname === "/docs" ||
            window.location.pathname.startsWith("/docs/") ||
            window.location.pathname.startsWith("/forms/")
          ) {
            break;
          }
          // background requests should leave the reader on the page
          if (url === "/api/announcements/visible" || url === "/api/pages/visit")
            break;

          // Handle unauthorized error
          redirectToLogin();
          break;
        }
        case 403:
          // Handle forbidden error
          break;
        case 404:
          // Handle not found error
          if (
            error.response.data.message
              .toLowerCase()
              .includes("workspace not found")
          ) {
            console.log("workspace not found");
            if (
              !isCloud() &&
              window.location.pathname != APP_ROUTE.AUTH.SETUP
            ) {
              window.location.href = APP_ROUTE.AUTH.SETUP;
            }
          }
          break;
        case 500:
          // Handle internal server error
          break;
        default:
          break;
      }
    }
    return Promise.reject(error);
  },
);

// stays set after a successful logout, so callers must leave with a full page load
let loggingOut = false;

export function setLoggingOut(value: boolean): void {
  loggingOut = value;
}

export function redirectToLogin(options?: { loggedOut?: boolean }): void {
  if (loggingOut) return;
  const exemptPaths = [
    APP_ROUTE.AUTH.LOGIN,
    APP_ROUTE.AUTH.SIGNUP,
    APP_ROUTE.AUTH.FORGOT_PASSWORD,
    APP_ROUTE.AUTH.PASSWORD_RESET,
    APP_ROUTE.AUTH.MFA_CHALLENGE,
    APP_ROUTE.AUTH.MFA_SETUP_REQUIRED,
    "/invites",
    // the oauth consent page redirects to login itself, preserving its query string
    "/oauth/consent",
  ];
  const { pathname, search, hash } = window.location;
  if (!exemptPaths.some((path) => pathname.startsWith(path))) {
    const params = new URLSearchParams();
    if (options?.loggedOut) params.set("logout", "1");
    if (pathname !== APP_ROUTE.HOME) {
      params.set("redirect", pathname + search + hash);
    }
    const query = params.toString();
    window.location.href = query
      ? `${APP_ROUTE.AUTH.LOGIN}?${query}`
      : APP_ROUTE.AUTH.LOGIN;
  }
}

export default api;
