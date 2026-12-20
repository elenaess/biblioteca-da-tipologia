import { dateLocale, detectSupportedLocale, normalizeWebLocale, t, type WebLocale, type TranslationKey } from "../../../packages/domain/src/i18n";
let locale: WebLocale = detectSupportedLocale(navigator.languages);
try { locale = normalizeWebLocale(localStorage.getItem("bdt.locale.v1")) ?? locale; } catch {}
document.documentElement.lang = locale === "neo" ? "art-x-neo" : dateLocale(locale);
document.title = t(locale,"appPage.title") + " | " + t(locale,"site.title");
const labels: Record<string, TranslationKey> = {
  "app-title":"appPage.title","app-description":"appPage.description","app-download":"appInvite.download","app-install":"appPage.install",
};
for (const [id,key] of Object.entries(labels)) document.getElementById(id)!.textContent = t(locale,key);
const brand = document.getElementById("brand") as HTMLImageElement;
brand.alt = t(locale,"site.title");
brand.src = locale === "neo" ? "./brand-symbol.png" : "./brand-wordmark-" + locale + ".png";
if (locale === "neo") { brand.style.width = "56px"; brand.style.height = "auto"; }
