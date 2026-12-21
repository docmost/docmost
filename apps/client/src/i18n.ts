import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import Backend from "i18next-http-backend";
import { LANGUAGE_OPTIONS } from "@/lib/constants.ts";

function getInitialLanguage(): string {
  // Use the last session's locale before the account request finishes.
  try {
    const currentUser = JSON.parse(localStorage.getItem("currentUser") ?? "null");
    const locale = currentUser?.user?.locale;
    if (locale === "en") return "en-US";
    if (LANGUAGE_OPTIONS.some((option) => option.value === locale)) return locale;
  } catch {
    // Storage can be unavailable in a private browser.
  }

  // Public pages carry the workspace language in <html lang>.
  const serverLanguage = document.documentElement.lang;
  return LANGUAGE_OPTIONS.some((option) => option.value === serverLanguage)
    ? serverLanguage
    : "en-US";
}

const initialLanguage = getInitialLanguage();
const catalogs = Object.keys(import.meta.glob("/public/locales/*/translation.json"));

document.documentElement.dir = i18n.dir(initialLanguage);
i18n.on("languageChanged", (lng) => {
  document.documentElement.lang = i18n.resolvedLanguage || lng;
  document.documentElement.dir = i18n.dir(lng);
});

i18n
  // load translation using http -> see /public/locales (i.e. https://github.com/i18next/react-i18next/tree/master/example/react/public/locales)
  // learn more: https://github.com/i18next/i18next-http-backend
  // want your translations to be loaded from a professional CDN? => https://github.com/locize/react-tutorial#step-2---use-the-locize-cdn
  .use(Backend)
  // pass the i18n instance to react-i18next.
  .use(initReactI18next)
  // init i18next
  // for all options read: https://www.i18next.com/overview/configuration-options
  .init({
    lng: initialLanguage,
    fallbackLng: "en-US",
    debug: false,
    load: "currentOnly",
    backend: {
      // Fall back to English without a 404 until Crowdin ships the catalog.
      loadPath: ([lng]: string[]) =>
        catalogs.includes(`/public/locales/${lng}/translation.json`)
          ? "/locales/{{lng}}/{{ns}}.json"
          : "",
    },

    interpolation: {
      escapeValue: false, // not needed for react as it escapes by default
    },
    react: {
      useSuspense: false,
    }
  });

export default i18n;
