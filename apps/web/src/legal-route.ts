export type LegalKind = "privacidade" | "termos";

/** Both Cloudflare clean URLs and the original .html addresses stay public. */
export function legalRoute(pathname: string): LegalKind | null {
  const match = /(?:^|\/)(privacidade|termos)(?:\.html)?\/?$/.exec(pathname);
  return match ? match[1] as LegalKind : null;
}

export function legalHomePath(pathname: string): string {
  return legalRoute(pathname) ? pathname.replace(/(?:privacidade|termos)(?:\.html)?\/?$/, "") || "/" : pathname;
}

/** Direct legal documents live outside the hash router. Links from their
 * shared site shell must return to the real catalogue URL, not a hash on
 * the legal document itself. Works on Pages and GitHub project hosting. */
export function legalSiteHref(pathname: string, route: string): string {
  return legalHomePath(pathname) + (route === "/" ? "" : "#" + route);
}
