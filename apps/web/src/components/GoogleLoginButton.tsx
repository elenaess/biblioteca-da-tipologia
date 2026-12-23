import { useEffect, useRef, useState } from "react";
import { client, migrationPreview } from "../context";
import { useLocale } from "../i18n/LocaleContext";
import { renderGoogleLoginButton, resolveGoogleWebClientId } from "../google-identity";

// Only offer One Tap once per page lifetime, not on every account-page render.
let oneTapAttempted = false;
export function suppressGoogleOneTap() {
  oneTapAttempted = true;
  window.google?.accounts?.id?.cancel?.();
}

export default function GoogleLoginButton({ login, notice, disabled }: {
  login: () => Promise<void>; notice:(message:string)=>void; disabled:boolean;
}) {
  const {locale,t} = useLocale();
  const parent = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const [ready,setReady] = useState(false);
  const [busy,setBusy] = useState(false);
  const [fallback,setFallback] = useState(false);
  const clientId = migrationPreview ? "" : resolveGoogleWebClientId(import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID);
  useEffect(() => {
    const node = parent.current;
    const auth = client?.auth;
    if (!node || !clientId || !auth || disabled || fallback || (locale === "neo" || locale === "tok")) return;
    let active = true;
    let cleanup: (() => void) | undefined;
    setReady(false);
    async function setup() {
      // Do not prompt before Supabase has restored an existing session.
      const {data,error} = await auth!.getSession();
      if (!active || data.session) return;
      if (error) { setFallback(true); return; }
      const rendered = await renderGoogleLoginButton(node!,clientId,(locale === "neo" || locale === "tok") || locale === "pt" ? "pt-BR" : locale,async ({token,nonce}) => {
        if (!active || inFlight.current) return;
        oneTapAttempted = true;
        inFlight.current = true;
        setBusy(true);
        try {
          const {error} = await auth!.signInWithIdToken({provider:"google",token,nonce});
          if (active && error) { notice((locale === "neo" || locale === "tok") ? t("auth.loginFailed") : error.message); setFallback(true); }
        } catch { if (active) { notice(t("common.retry")); setFallback(true); } }
        finally { inFlight.current = false; if (active) setBusy(false); }
      },()=>active && !inFlight.current);
      if (!active) { if(rendered)rendered(); return; }
      if(rendered)cleanup=rendered;
      setReady(Boolean(rendered));
      if (rendered && !oneTapAttempted && !inFlight.current) {
        oneTapAttempted = true;
        // Use the SAME GIS initialization, nonce and callback as the official button.
        // Dismissal / browser suppression leaves the button usable.
        try { window.google?.accounts?.id?.prompt(); } catch { /* button remains available */ }
      }
    }
    void setup().catch(()=>{if(active)setFallback(true);});
    return ()=>{
      active=false;
      cleanup?.();
      window.google?.accounts?.id?.cancel?.();
      node.replaceChildren();
    };
  },[clientId,locale,disabled,fallback,notice,t]);

  async function loginFallback() {
    if (disabled || inFlight.current) return;
    suppressGoogleOneTap();
    inFlight.current = true;
    setBusy(true);
    setFallback(true);
    try {
      // A manual fallback must not start another One Tap prompt.
      if (client) {
        const {error} = await client.auth.signInWithOAuth({
          provider:"google", options:{redirectTo:location.origin + location.pathname},
        });
        if(error) notice((locale === "neo" || locale === "tok") ? t("auth.loginFailed") : error.message);
      } else await login();
    } catch { notice(t("common.retry")); }
    finally { inFlight.current = false; setBusy(false); }
  }

  return <>
    {locale !== "neo" && locale !== "tok" && clientId && !disabled && !fallback && <div className="google-official-button" ref={parent} aria-busy={busy}/>}
    {((locale === "neo" || locale === "tok") || !ready || fallback || disabled) && <button className="button google-button account-google-button" type="button" disabled={disabled || busy} onClick={()=>void loginFallback()}>
      <img className="google-icon" src="./google.svg" alt="" width="20" height="20"/>
      {t("account.continueGoogle")}
    </button>}
  </>;
}
