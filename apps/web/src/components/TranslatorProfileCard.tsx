import { useLocale } from "../i18n/LocaleContext";
import type { TranslationKey } from "../../../../packages/domain/src";
import { useState } from "react";
import { findKnownTranslator } from "./translator-profiles";
import "./translator-profile.css";

function TranslatorAvatar({ name, avatar }: { name: string; avatar: string | null }) {
  const [failed, setFailed] = useState(false);
  return <div className="translator-avatar" aria-hidden="true">
    {avatar && !failed ? <img src={avatar} alt="" loading="lazy" onError={() => setFailed(true)} /> : name.charAt(0)}
  </div>;
}

// Original Ocarina mark: ocarina-music/app/src/main/res/drawable/ocarina_logo.xml.
function OcarinaMark() {
  return <svg className="translator-project-mark" viewBox="0 0 108 108" role="img" aria-label="Ocarina" focusable="false">
    <path fill="currentColor" d="M19.59,13.0 L26.62,28.1 L28.76,33.9 L29.52,37.07 L29.38,39.14 L27.24,40.79 L23.45,41.62 L18.97,41.69 L25.59,43.83 L27.86,45.21 L29.38,47.0 L29.66,49.41 L29.1,51.76 L26.21,57.76 L30.14,54.31 L33.17,52.66 L35.79,52.31 L37.38,53.07 L41.59,57.9 L47.59,66.59 L64.83,94.93 L56.9,79.34 L50.41,65.41 L46.83,56.1 L46.0,52.66 L46.14,50.66 L47.52,49.76 L49.72,49.28 L59.52,48.93 L72.28,49.55 L88.97,51.0 L72.41,48.1 L58.55,44.93 L51.1,42.52 L48.62,41.28 L47.52,40.31 L46.97,39.0 L47.1,37.0 L49.1,31.48 L53.52,23.48 L59.17,14.86 L51.38,23.69 L45.03,29.97 L40.28,33.69 L38.14,34.72 L36.62,34.86 L33.86,33.0 L30.07,28.72 L25.31,22.1 Z" />
  </svg>;
}

export default function TranslatorProfileCard({ translators }: { translators: readonly string[] }) {
  const { t } = useLocale();
  const profile = findKnownTranslator(translators);
  if (!profile) return null;
  const role = t(profile.role === "Tradutora" ? "translator.roleFemale" : "translator.role");
  const key = profile.name.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  return <section className="translator-profile-section" aria-label={role + ": " + profile.name} data-no-i18n>
    <article className={"translator-profile-card translator-tone-" + profile.tone}>
      <header className="translator-profile-header">
        <TranslatorAvatar key={profile.name + (profile.avatar ?? "")} name={profile.name} avatar={profile.avatar} />
        <div className="translator-identity">
          <div className="translator-name-row">
            <div className="translator-name-group">
              <h2>{profile.name}</h2>
              <span className="translator-type-tag">{profile.tag}</span>
            </div>
            <span className="translator-credit-label">{t("book.aboutTranslation")}</span>
          </div>
          <span className="translator-role">{role}</span>
        </div>
      </header>
      <div className="translator-profile-footer">
        <p className="translator-bio">{t(("translator." + key) as TranslationKey)}</p>
        {profile.project === "ocarina" && <OcarinaMark />}
        {profile.project === "luisa" && <span className="translator-project-mark translator-luisa-mark" role="img" aria-label={t("translator.symbol")} />}
      </div>
    </article>
  </section>;
}
