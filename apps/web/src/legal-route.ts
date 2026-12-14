/** Recognize only our two public documents, not unrelated application paths. */
export function legalRoute(pathname: string): "privacidade" | "termos" | null {
  const match = /(?:^|\/)(privacidade|termos)(?:\.html)?\/?$/.exec(pathname);
  return match ? match[1] as "privacidade" | "termos" : null;
}

/** If a host serves the SPA shell rather than the requested HTML, display the
 * same trusted, bundled legal document without loading accounts or catalogue. */
export async function showLegalDocument(kind: "privacidade" | "termos") {
  const [documentSource, css] = await Promise.all([
    kind === "privacidade" ? import("../privacidade.html?raw") : import("../termos.html?raw"),
    import("../legal.css?raw"),
  ]);
  const parsed = new DOMParser().parseFromString(documentSource.default, "text/html");
  const basePath = location.pathname.replace(/(?:privacidade|termos)(?:\.html)?\/?$/, "");
  const base = document.createElement("base");
  base.href = new URL(basePath, location.origin).href;
  // Preserve in-document anchor navigation, even if served with a trailing slash.
  for (const a of parsed.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
    a.setAttribute("href", location.pathname + a.getAttribute("href"));
  }
  const style = document.createElement("style");
  style.textContent = css.default;
  const head = [...parsed.head.children].filter(node => !(node.tagName === "LINK" && node.getAttribute("rel") === "stylesheet"));
  document.documentElement.lang = "pt-BR";
  document.head.replaceChildren(base, ...head, style);
  document.body.replaceChildren(...parsed.body.childNodes);
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
