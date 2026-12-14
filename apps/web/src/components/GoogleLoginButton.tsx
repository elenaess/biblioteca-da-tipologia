import { useEffect, useRef, useState } from "react";
import { client } from "../context";
import { useLocale } from "../i18n/LocaleContext";
import { renderGoogleLoginButton, resolveGoogleWebClientId } from "../google-identity";

export default function GoogleLoginButton({ login, notice, disabled }: {
  login: () => Promise<void>; notice:(message:string)=>void; disabled:boolean;
}) {
  const {locale,t} = useLocale();
  const parent = useRef<HTMLDivElement>(null);
  const [ready,setReady] = useState(false);
  const [busy,setBusy] = useState(false);
  const [fallback,setFallback] = useState(false);
  const clientId = resolveGoogleWebClientId(import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID);
  useEffect(() => {
    const node = parent.current;
    if (!node || !clientId || !client || disabled || fallback) return;
    let active = true;
    setReady(false);
    void renderGoogleLoginButton(node,clientId,locale === "pt" ? "pt-BR" : locale,async ({token,nonce}) => {
      setBusy(true);
      try {
        const {error} = await client!.auth.signInWithIdToken({provider:"google",token,nonce});
        if (error) { notice(error.message); setFallback(true); }
      } catch { notice(t("common.retry")); setFallback(true); }
      finally { if (active) setBusy(false); }
    },()=>active).then(value=>{if(active)setReady(value);}).catch(()=>{if(active)setFallback(true);});
    return ()=>{active=false;node.replaceChildren();};
  },[clientId,locale,disabled,fallback,notice,t]);
  return <>
    {clientId && !disabled && !fallback && <div className="google-official-button" ref={parent} aria-busy={busy}/>}
    {(!ready || fallback || disabled) && <button className="button google-button account-google-button" type="button" disabled={disabled || busy} onClick={()=>void login()}>
      <img className="google-icon" src="./google.svg" alt="" width="20" height="20"/>
      {t("account.continueGoogle")}
    </button>}
  </>;
}
