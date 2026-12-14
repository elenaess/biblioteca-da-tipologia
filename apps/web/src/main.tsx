import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { legalRoute, showLegalDocument } from "./legal-route";
import { LocaleProvider } from "./i18n/LocaleContext";
import "./styles.css";
import "./i18n/i18n.css";
import "./interface-polish.css";
const legal = legalRoute(window.location.pathname);
if (legal) {
  void showLegalDocument(legal).catch(() => {
    const root = document.getElementById("root");
    if (root) root.textContent = "Não foi possível carregar este documento. Atualize a página e tente novamente.";
  });
} else createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LocaleProvider><App /></LocaleProvider>
  </React.StrictMode>,
);
