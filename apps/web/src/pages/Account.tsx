import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Check,
  ChevronRight,
  CircleUserRound,
  LoaderCircle,
  LogOut,
  PenLine,
  Pencil,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useLibrary, repository, client, migrationPreview, migrationMemberWrites, migrationCommunity, migrationAdmin, migrationDiscord, migrationMobile } from "../context";
import { canManage } from "../../../../packages/domain/src";
import { MAX_AVATAR_BYTES } from "../../../../packages/domain/src/avatar";
import { useLocale } from "../i18n/LocaleContext";
import { useCommunityCopy } from "../community/copy";
import { getProfile as getPublicProfile, type PublicProfile } from "../community/api";
import LocaleFlags from "../i18n/LocaleFlags";
import GoogleLoginButton, { suppressGoogleOneTap } from "../components/GoogleLoginButton";

export default function Account() {
  const {
    user,
    profile,
    refreshProfile,
    role,
    login,
    logout,
    preview,
    notice,
  } = useLibrary();
  const { t, locale } = useLocale();
  const route = useLocation();
  const c = useCommunityCopy();
  const [mobileRequest, setMobileRequest] = useState<{flow:string;provider:string}|null>(null);
  const [mobileReturn, setMobileReturn] = useState("");
  const [mobileBusy, setMobileBusy] = useState(false);
  const [mobileError, setMobileError] = useState("");
  useEffect(() => {
    if (!migrationMobile) return;
    const q = new URLSearchParams(route.search);
    const flow = q.get("mobile"), provider = q.get("provider");
    try {
      if (flow && /^[a-zA-Z0-9_-]{43}$/.test(flow) && (provider === "google" || provider === "discord")) {
        const item = {flow,provider}; sessionStorage.setItem("bdt-mobile-flow",JSON.stringify(item)); setMobileRequest(item);
      } else {
        const item = JSON.parse(sessionStorage.getItem("bdt-mobile-flow") || "null");
        if(item && /^[a-zA-Z0-9_-]{43}$/.test(item.flow) && ["google","discord"].includes(item.provider))setMobileRequest(item);
      }
    } catch {}
  },[route.search]);
  async function authorizeMobile(){
    if(!mobileRequest||!client||!user||mobileBusy||user.app_metadata.provider!==mobileRequest.provider)return;
    setMobileBusy(true);setMobileError("");
    try {
      const {data:{session}}=await client.auth.getSession();
      if(!session||session.user.id!==user.id)throw Error();
      const res=await fetch("/v1/auth/mobile/authorize",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({flow:mobileRequest.flow})});
      if(!res.ok)throw Error();
      const {redirectUri}=await res.json();
      if(!["bibliotecadatipologia://auth/callback?flow=","bibliotecadatipologia-migration://auth/callback?flow="].some(prefix=>redirectUri===prefix+mobileRequest.flow))throw Error();
      sessionStorage.removeItem("bdt-mobile-flow");setMobileReturn(redirectUri);setMobileRequest(null);
    } catch {setMobileError("Não foi possível autorizar. Recomece o login pelo aplicativo.");}
    finally{setMobileBusy(false);}
  }
  function cancelMobile(){
    try{sessionStorage.removeItem("bdt-mobile-flow");}catch{}
    setMobileRequest(null);setMobileReturn("");setMobileError("");
    history.replaceState(null,"",location.pathname+"#/conta");
  }
  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(null);
  useEffect(() => {
    let active = true;
    setPublicProfile(null);
    if (user && (!migrationPreview || migrationCommunity)) void getPublicProfile(user.id, true).then(p => {
      if (active) setPublicProfile(p);
    }).catch(() => {});
    return () => { active = false; };
  }, [user?.id]);

  const [name, setName] = useState(user?.user_metadata.full_name || "");
  const [uploading, setUploading] = useState(false);
  const [discordBusy, setDiscordBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  async function loginDiscord() {
    if (!client || discordBusy) return;
    suppressGoogleOneTap();
    setDiscordBusy(true);
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: "discord",
        options: { redirectTo: location.origin + location.pathname },
      });
      if (error) notice(locale !== "pt" ? t("auth.loginFailed") : error.message);
    } catch {
      notice(t("common.retry"));
    } finally {
      setDiscordBusy(false);
    }
  }

  async function changePhoto(file?: File) {
    if (!file || !repository || !user) return;
    setUploading(true);
    try {
      if (file.size > MAX_AVATAR_BYTES) throw new Error("3 MB");
      await repository.uploadAvatar(await file.arrayBuffer());
      await refreshProfile();
      notice(t("account.changePhoto"));
    } catch (error) {
      notice(error instanceof Error && error.message === "3 MB" ? t("account.photoHint") : locale === "pt" && error instanceof Error ? error.message : t("admin.uploadFailed"));
    } finally {
      setUploading(false);
      if (photoInput.current) photoInput.current.value = "";
    }
  }

  useEffect(() => {
    setName(profile?.display_name || user?.user_metadata.full_name || "");
  }, [profile?.display_name, user?.id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await repository?.saveProfile({ display_name: name.trim() });
      await refreshProfile();
      notice(t("account.saveName"));
    } catch {
      notice(t("common.retry"));
    }
  }

  const displayName =
    profile?.display_name || user?.user_metadata.full_name || t("common.reader");
  const roleLabel =
    role === "owner"
      ? t("account.owner")
      : role === "admin"
        ? t("account.admin")
        : t("account.member");

  return (
    <div className="account-page account-page-appstyle">
      <div className="eyebrow">{t("account.eyebrow")}</div>
      <h1>{user ? t("account.title") : t("account.guestTitle")}</h1>

      {migrationMobile && (mobileRequest || mobileReturn) && <section className="account-profile-card">
        <h2>Entrar no aplicativo</h2>
        {mobileReturn ? <a className="button primary" href={mobileReturn}>Voltar ao aplicativo</a> : <>
          <p>Somente autorize se você iniciou este login no aplicativo da Biblioteca.</p>
          {!user ? <p>Entre com {mobileRequest?.provider === "google" ? "Google" : "Discord"}.</p> :
            user.app_metadata.provider !== mobileRequest?.provider ? <p>Saia e entre com o provedor escolhido no aplicativo.</p> :
              <button className="button primary" disabled={mobileBusy} onClick={()=>void authorizeMobile()}>Autorizar esta conta no aplicativo</button>}
          {mobileError && <p role="alert">{mobileError}</p>}
        </>}
        <button className="account-logout-button" onClick={cancelMobile}>Cancelar</button>
      </section>}
      {user ? (
        <section className="account-profile-card">
          <div className="account-avatar-wrap">
            <div className="account-avatar account-avatar-large">
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt=""
                  referrerPolicy="no-referrer"
                />
              ) : (
                <UserRound size={44} />
              )}
            </div>

            <input
              ref={photoInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              aria-label={t("account.changePhoto")}
              disabled={uploading || (migrationPreview && !migrationMemberWrites)}
              onChange={(e) => void changePhoto(e.target.files?.[0])}
            />

            <button
              className="account-photo-edit"
              type="button"
              aria-label={t("account.changePhoto")}
              aria-busy={uploading}
              disabled={uploading || (migrationPreview && !migrationMemberWrites)}
              onClick={() => photoInput.current?.click()}
            >
              {uploading ? (
                <LoaderCircle className="account-spin" size={16} />
              ) : (
                <Pencil size={16} />
              )}
            </button>
          </div>

          <h2 className="account-profile-name" data-no-i18n>
            {displayName}
          </h2>
          <span className="badge account-role-badge">{migrationPreview && !migrationMemberWrites ? "Somente leitura" : roleLabel}</span>
          <p className="account-profile-email" data-no-i18n>
            {user.email}
          </p>

          {(!migrationPreview || migrationMemberWrites) && <form className="account-name-editor" onSubmit={save}>
            <button
              className="account-name-confirm"
              type="submit"
              aria-label={t("account.saveName")}
              title={t("account.saveName")}
            >
              <Check size={20} />
            </button>
            <input
              aria-label={t("account.displayName")}
              value={name}
              maxLength={80}
              required
              placeholder={t("account.displayName")}
              onChange={(e) => setName(e.target.value)}
            />
          </form>}

          <small className="account-photo-hint">{t("account.photoHint")}</small>

          {publicProfile?.id === user.id && (
            <Link className="account-community-link" to={"/comunidade/perfil/" + encodeURIComponent(publicProfile.username)}>
              <CircleUserRound size={21} aria-hidden="true"/>
              <span><strong>{c("publicProfile")}</strong><small data-no-i18n>@{publicProfile.username}</small></span>
              <ChevronRight size={18} aria-hidden="true"/>
            </Link>
          )}

          {(!migrationPreview || migrationAdmin) && canManage(role) && (
            <Link className="button primary account-admin-button" to="/admin">
              <ShieldCheck size={18} />
              {t("account.openAdmin")}
            </Link>
          )}

          <button className="account-logout-button" type="button" onClick={() => { suppressGoogleOneTap(); void logout(); }}>
            <LogOut size={18} />
            {t("account.logout")}
          </button>
        </section>
      ) : (
        <section className="account-profile-card account-guest-card">
          <div className="account-avatar account-avatar-large account-avatar-fallback">
            <UserRound size={44} />
          </div>
          <h2 className="account-profile-name">{t("account.welcome")}</h2>
          <p className="account-guest-copy">{t("account.guestDescription")}</p>
          {migrationDiscord && new URLSearchParams(route.search).get("discord")==="error" && <p role="alert">Não foi possível entrar pelo Discord. Tente novamente.</p>}
          <div className="account-login-actions">
          <GoogleLoginButton login={login} notice={notice} disabled={preview || discordBusy}/>
          <button
            className="button google-button account-google-button"
            type="button"
            disabled={preview || discordBusy || (migrationPreview && !migrationDiscord)}
            aria-busy={discordBusy}
            onClick={() => void loginDiscord()}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="#5865F2" aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
              <path d="M20.317 4.369a19.791 19.791 0 0 0-4.885-1.515c-.211.38-.47.89-.645 1.295a18.27 18.27 0 0 0-5.574 0 12.64 12.64 0 0 0-.652-1.295A19.736 19.736 0 0 0 3.67 4.373C.572 8.953-.267 13.42.152 17.827a19.9 19.9 0 0 0 5.993 3.026 14.7 14.7 0 0 0 1.284-2.08 12.9 12.9 0 0 1-2.018-.963c.17-.125.335-.255.495-.39a14.1 14.1 0 0 0 12.188 0c.162.135.327.265.495.39-.64.38-1.315.702-2.02.964.372.73.8 1.424 1.283 2.08a19.85 19.85 0 0 0 5.993-3.024c.5-5.108-.838-9.533-3.528-13.461ZM8.02 15.331c-1.183 0-2.155-1.083-2.155-2.412s.95-2.414 2.155-2.414 2.177 1.095 2.155 2.414c0 1.329-.95 2.412-2.155 2.412Zm7.96 0c-1.183 0-2.155-1.083-2.155-2.412s.95-2.414 2.155-2.414 2.177 1.095 2.155 2.414c0 1.329-.95 2.412-2.155 2.412Z"/>
            </svg>
            {t("account.continueDiscord")}
          </button>
          </div>
          <a className="privacy-reference account-privacy-reference" href="./privacidade.html"><ShieldCheck size={14} aria-hidden="true"/>{t("legal.privacy")}</a>
        </section>
      )}

      <LocaleFlags />

      {preview && (
        <Link className="editor-preview-link" to="/editor">
          <PenLine size={18} />
          {t("common.edit")}
        </Link>
      )}
    </div>
  );
}

