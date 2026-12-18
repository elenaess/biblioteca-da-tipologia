import { useEffect, useRef } from "react";
import { Download, X } from "lucide-react";
import { useLocale } from "./i18n/LocaleContext";
import "./app-download.css";

const apk = "https://github.com/elenaess/biblioteca-da-tipologia/releases/download/v2.4.3/Biblioteca-da-Tipologia-2.4.3-arm64.apk";
const seenKey = "bdt.appInviteSeen";
const copy = {
  pt: ["Agora temos um aplicativo!", "Leia com mais facilidade no celular ou tablet. Baixe agora!", "Baixar para Android", "Fechar"],
  en: ["We now have an app!", "Read more easily on your phone or tablet. Get the app now!", "Download for Android", "Close"],
  es: ["¡Ya tenemos una aplicación!", "Lee con más comodidad en tu móvil o tableta. ¡Descárgala ahora!", "Descargar para Android", "Cerrar"],
};

function mobileOrTablet() {
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk\//i.test(navigator.userAgent)) return true;
  if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
  return window.matchMedia?.("(pointer: coarse) and (hover: none) and (max-width: 1366px)").matches;
}

export default function AppDownload() {
  const { locale } = useLocale();
  const [title, description, download, close] = copy[locale];
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog?.showModal || !mobileOrTablet()) return;
    // Defer until mounted, including React Strict Mode's initial remount.
    const frame = requestAnimationFrame(() => {
      try {
        if (localStorage.getItem(seenKey)) return;
        // Skip the prompt when the browser cannot remember it across visits.
        localStorage.setItem(seenKey, "1");
      } catch { return; }
      try { dialog.showModal(); }
      catch { localStorage.removeItem(seenKey); }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <dialog ref={ref} className="app-invite" aria-labelledby="invite-title" aria-describedby="invite-description"
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="app-invite-content">
        <button type="button" className="app-invite-close" aria-label={close} onClick={() => ref.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
        <img src="./brand-symbol.png" width="48" height="48" alt="" />
        <h2 id="invite-title">{title}</h2>
        <p id="invite-description">{description}</p>
        <a className="button primary" href={apk} onClick={() => ref.current?.close()}>
          <Download size={18} aria-hidden="true" />{download}
        </a>
      </div>
    </dialog>
  );
}
