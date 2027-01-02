const LANGUAGES = ["en", "pt-BR", "es"];
const STORAGE_KEY = "pagefang-lang";

// The site's front page. This file sits in v/<version>/src/.
export const ROOT = new URL("../../../", import.meta.url);

let language = "en";
let messages = {};

const match = (tag) => {
  const base = String(tag).toLowerCase().split("-")[0];
  return LANGUAGES.find((known) => known.toLowerCase().split("-")[0] === base);
};

function saved() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked. The choice is then just not remembered.
    return null;
  }
}

/** `?lang=`, then a localized page, then the saved choice, then the browser, then English. */
export function preferredLanguage() {
  const wanted = [new URLSearchParams(location.search).get("lang"), document.documentElement.dataset.pageLanguage, saved(), ...navigator.languages];
  return wanted.filter(Boolean).map(match).find(Boolean) ?? "en";
}

export async function useLanguage(next, { remember = false } = {}) {
  const response = await fetch(new URL(`../i18n/${next}.json`, import.meta.url));
  messages = await response.json();
  language = next;
  document.documentElement.lang = next;
  if (remember) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // See saved().
    }
  }
  for (const element of document.querySelectorAll("[data-i18n]")) element.textContent = t(element.dataset.i18n);
  for (const element of document.querySelectorAll("[data-i18n-href]")) element.href = new URL(t(element.dataset.i18nHref), ROOT).href;
  for (const element of document.querySelectorAll("[data-i18n-placeholder]")) element.placeholder = t(element.dataset.i18nPlaceholder);
  for (const element of document.querySelectorAll("[data-i18n-label]")) element.setAttribute("aria-label", t(element.dataset.i18nLabel));
}

export function t(key, values = {}) {
  const text = messages[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? "");
}

export const currentLanguage = () => language;
export const number = (value, options) => new Intl.NumberFormat(language, options).format(value);

export function size(bytes) {
  const [unit, divisor] = bytes >= 1e6 ? ["megabyte", 1e6] : bytes >= 1e3 ? ["kilobyte", 1e3] : ["byte", 1];
  const digits = unit === "megabyte" ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 };
  return number(bytes / divisor, { style: "unit", unit, unitDisplay: "short", ...digits });
}
