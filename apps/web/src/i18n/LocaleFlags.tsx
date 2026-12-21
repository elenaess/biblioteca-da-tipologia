import { ChevronDown } from "lucide-react";
import type { WebLocale } from "../../../../packages/domain/src";
import { useLocale } from "./LocaleContext";

type FlagLocale = WebLocale;

function FlagCircle({ locale }: { locale: FlagLocale }) {
  if (locale === "neo") return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs><clipPath id="clip-neo-earth"><circle cx="32" cy="32" r="32"/></clipPath></defs>
      <g clipPath="url(#clip-neo-earth)">
        <rect width="64" height="64" fill="#43a9de"/>
        <path d="M7 8L22 5 31 11 28 17 19 19 19 25 26 30 20 36 12 30 4 24ZM25 34L36 36 41 43 34 53 29 61 24 48 20 40ZM41 4L57 10 64 18 56 26 48 24 43 31 37 27 36 19 44 15ZM47 42L55 38 63 45 59 54 49 52Z" fill="#69c970"/>
        <path d="M12 15Q20 7 32 8" stroke="#fff" strokeOpacity=".35" strokeWidth="3" fill="none" strokeLinecap="round"/>
      </g>
    </svg>);
  if (locale === "tok") return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="32" fill="#ffda59"/>
      <g fill="none" stroke="#25211c" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="32" cy="36" r="17"/><path d="M23 37Q32 49 41 37M32 13V7M20 16L16 11M44 16L48 11"/>
      </g>
    </svg>);
  if (locale === "fr" || locale === "ru") return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs><clipPath id={`clip-${locale}-flag`}><circle cx="32" cy="32" r="32"/></clipPath></defs>
      <g clipPath={`url(#clip-${locale}-flag)`}>
        <rect width="64" height="64" fill="white"/>
        {locale === "fr" ? <><rect width="21.34" height="64" fill="#23449c"/><rect x="42.66" width="21.34" height="64" fill="#df3b44"/></> : <><rect y="21.33" width="64" height="21.34" fill="#2456ad"/><rect y="42.66" width="64" height="21.34" fill="#df3943"/></>}
      </g>
    </svg>);
  if (locale === "pt") {
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id="clip-pt-flag"><circle cx="32" cy="32" r="32" /></clipPath>
        </defs>
        <g clipPath="url(#clip-pt-flag)">
          <rect width="64" height="64" fill="#039b3a" />
          <polygon points="32,10 54,32 32,54 10,32" fill="#ffdf00" />
          <circle cx="32" cy="32" r="12" fill="#1f2b88" />
          <path d="M22 29.5c7.5-2.8 14.5-2.8 20 0" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      </svg>
    );
  }
  if (locale === "en") {
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id="clip-en-flag"><circle cx="32" cy="32" r="32" /></clipPath>
        </defs>
        <g clipPath="url(#clip-en-flag)">
          <rect width="64" height="64" fill="#ffffff" />
          {Array.from({ length: 7 }).map((_, i) => (
            <rect key={i} x="0" y={i * 10} width="64" height="5" fill="#c83b32" />
          ))}
          <rect x="0" y="0" width="30" height="28" fill="#22408c" />
          {Array.from({ length: 3 }).flatMap((_, row) =>
            Array.from({ length: 4 }).map((__, col) => (
              <circle key={`${row}-${col}`} cx={5 + col * 6.5 + (row % 2 ? 3 : 0)} cy={6 + row * 7} r="1.2" fill="#ffffff" />
            )),
          )}
        </g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="clip-es-flag"><circle cx="32" cy="32" r="32" /></clipPath>
      </defs>
      <g clipPath="url(#clip-es-flag)">
        <rect x="0" y="0" width="21.34" height="64" fill="#1f8b4c" />
        <rect x="21.33" y="0" width="21.34" height="64" fill="#ffffff" />
        <rect x="42.66" y="0" width="21.34" height="64" fill="#d5423a" />
        <circle cx="32" cy="32" r="4.2" fill="#b7852d" />
        <circle cx="32" cy="32" r="2.1" fill="#8f5b1f" />
      </g>
    </svg>
  );
}

export default function LocaleFlags() {
  const { locale, setLocale, options, t } = useLocale();
  return (
    <section className="locale-picker" aria-label={t("account.language")}>
      <div className="locale-picker-copy">
        <strong>{t("account.language")}</strong>
        <small>{t("account.languageHint")}</small>
        {locale === "neo" && <small>{t("account.neoNotice")}</small>}
      </div>
      <div className="locale-options">
        <div className="locale-option locale-select-wrap">
          <span className="locale-flag" aria-hidden="true"><FlagCircle locale={locale}/></span>
          <select className="locale-select" aria-label={t("account.language")} value={locale}
            onChange={event => {
              const option=options.find(item=>item.locale===event.target.value);
              if(option)setLocale(option.locale);
            }}>
            {options.map(option=><option key={option.locale} value={option.locale}>{option.label}</option>)}
          </select>
          <ChevronDown size={17} className="locale-chevron" aria-hidden="true"/>
        </div>
      </div>
    </section>
  );
}
