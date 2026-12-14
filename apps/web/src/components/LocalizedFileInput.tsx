import { useState } from "react";
import { useLocale } from "../i18n/LocaleContext";
export default function LocalizedFileInput({ accept, disabled, onFile }: { accept: string; disabled?: boolean; onFile: (file: File) => void }) {
  const { t } = useLocale();
  const [name, setName] = useState("");
  return <span className="localized-file-input">
    <span className="localized-file-button">{t("admin.chooseFile")}</span>
    <span className="localized-file-name" aria-hidden="true">{name || t("admin.noFile")}</span>
    <input type="file" accept={accept} disabled={disabled} aria-label={t("admin.chooseFile")} onChange={event => {
      const file = event.target.files?.[0];
      if (file) { setName(file.name); onFile(file); }
      event.target.value = "";
    }}/>
  </span>;
}
