import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { legalRoute, legalHomePath } from "./legal-route";
import { LocaleProvider } from "./i18n/LocaleContext";
import "./styles.css";
import "./i18n/i18n.css";
import "./interface-polish.css";
if (/^[/](serafina|morgana)[/]?$/.test(location.pathname)) {
  history.replaceState(history.state, "", "/" + location.search + (location.hash || "#/serafina"));
}
const legal = legalRoute(window.location.pathname);
if (legal) {
  const base = document.createElement("base");
  base.href = new URL(legalHomePath(window.location.pathname), window.location.origin).href;
  document.head.prepend(base);
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LocaleProvider><App legalDocument={legal || undefined}/></LocaleProvider>
  </React.StrictMode>,
);
