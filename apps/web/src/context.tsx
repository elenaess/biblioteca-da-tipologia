import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { createMigrationClient } from "./migration-client";
import {
  makeClient,
  Repository,
  type Book,
  type Publication,
  type Role,
  type Profile,
} from "../../../packages/data/src";
import seedBooks from "../../../packages/domain/src/books.json";
import seedPublications from "../../../packages/domain/src/publications.json";
import { projectConfig } from "../../../packages/domain/src/project-config";
import { getGoogleIdToken, resolveGoogleWebClientId } from "./google-identity";
import { useLocale } from "./i18n/LocaleContext";
import { restoreCoverCache, warmCoverCache } from "./cover-cache";
export const migrationPreview = import.meta.env.VITE_MIGRATION_READONLY === "1";
export const migrationMemberWrites = migrationPreview && import.meta.env.VITE_MIGRATION_MEMBER_WRITES === "1";
export const migrationCommunity = migrationMemberWrites && import.meta.env.VITE_MIGRATION_COMMUNITY === "1";
export const migrationAdmin = migrationCommunity && import.meta.env.VITE_MIGRATION_ADMIN === "1";
export const migrationAuth = migrationAdmin && import.meta.env.VITE_MIGRATION_AUTH === "1";
export const migrationMobile = migrationAuth && import.meta.env.VITE_MIGRATION_MOBILE === "1";
export const migrationDiscord = migrationAuth && import.meta.env.VITE_MIGRATION_DISCORD === "1";
export const migrationSerafina = migrationAuth && import.meta.env.VITE_MIGRATION_SERAFINA === "1";
export const migrationPayments = migrationSerafina && import.meta.env.VITE_MIGRATION_PAYMENTS === "1";
export const client = migrationPreview
  ? createMigrationClient(import.meta.env.VITE_FIREBASE_CONFIG || "", window.location.origin, fetch, migrationMemberWrites, migrationCommunity, migrationAdmin, migrationAuth, migrationDiscord, migrationSerafina)
  : makeClient(
  import.meta.env.VITE_SUPABASE_URL || projectConfig.supabaseUrl,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || projectConfig.supabasePublishableKey,
  {
    auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true },
  },
);
export const repository = client ? new Repository(client) : null;
interface State {
  books: Book[];
  publications: Omit<Publication, "html">[];
  user: User | null;
  role: Role | null;
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  notice: (s: string) => void;
  preview: boolean;
}
const C = createContext<State>(null!);
export const useLibrary = () => useContext(C);
export function LibraryProvider({ children }: { children: ReactNode }) {
  const {t, locale} = useLocale();
  const copy = useRef({t,locale}); copy.current = {t,locale};
  const [books, setBooks] = useState<Book[]>(
    client ? [] : (seedBooks as Book[]),
  );
  const [publications, setPublications] = useState<Omit<Publication, "html">[]>(
    client ? [] : (seedPublications as Publication[]),
  );
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const loadVersion = useRef(0);
  const [loading, setLoading] = useState(!!client);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const notice = useCallback((s: string) => setToast(s), []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 5000);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const reload = useCallback(async () => {
    if (!repository) return;
    setError("");
    const version = ++loadVersion.current;
    try {
      const [b, p] = await Promise.all([
        repository.books().then(async books => {
          await restoreCoverCache(books);
          void warmCoverCache(books);
          return books;
        }),
        repository.publicationSummaries(),
      ]);
      if (version === loadVersion.current) {
        setBooks(b);
        setPublications(p);
      }
    } catch (e) {
      setError(
        copy.current.locale === "pt" && e instanceof Error ? e.message : copy.current.t("error.collection"),
      );
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!client) return;
    let active = true,
      sequence = 0,
      previousId: string | null | undefined;
    const sync = async (u: User | null) => {
      if (!active) return;
      const current = ++sequence;
      setUser(u);
      if (previousId !== u?.id) {
        previousId = u?.id;
        loadVersion.current++;
        setRole(null);
        setProfile(null);
        setBooks([]);
        setPublications([]);
        setLoading(true);
      }
      if (u) await client!.rpc("claim_owner");
      if (!active || current !== sequence) return;
      const catalogue = reload();
      if (u) {
        try {
          const [role, profile] = await Promise.all([
            repository!.role(),
            repository!.profile(u.id),
          ]);
          if (active && current === sequence) {
            setRole(role);
            setProfile(profile);
          }
        } catch {
          notice(copy.current.t("auth.permissionsError"));
        }
      }
      await catalogue;
    };
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED") return;
      setTimeout(() => void sync(session?.user ?? null), 0);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [reload, notice]);
  async function refreshProfile() {
    if (user && repository) setProfile(await repository.profile(user.id));
  }
  async function login() {
    if (!client) {
      notice(t("auth.loginUnavailable"));
      return;
    }

    if (migrationPreview) {
      const { error } = await client.auth.signInWithOAuth({provider:"google"});
      if(error)notice(error.message);
      return;
    }
    const googleWebClientId = resolveGoogleWebClientId(
      import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID,
    );

    if (googleWebClientId) {
      let googleCredential: { token: string; nonce: string } | null = null;

      try {
        googleCredential = await getGoogleIdToken(googleWebClientId);
      } catch {
        console.warn("Google Identity Services unavailable; using OAuth fallback.");
      }

      if (googleCredential) {
        try {
          const { error } = await client.auth.signInWithIdToken({
            provider: "google",
            token: googleCredential.token,
            nonce: googleCredential.nonce,
          });
          if (error) {
            notice(locale !== "pt" ? t("auth.loginFailed") : error.message);
            return;
          }
          return;
        } catch (error) {
          notice(
            locale === "pt" && error instanceof Error
              ? error.message
              : t("auth.loginFailed"),
          );
          return;
        }
      }
    }

    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + location.pathname },
    });
    if (error) notice(locale !== "pt" ? t("auth.loginFailed") : error.message);
  }
  async function logout() {
    if (!client) return;
    const { error } = await client.auth.signOut();
    if (error) notice(locale !== "pt" ? t("auth.loginFailed") : error.message);
    else {
      setUser(null);
      setRole(null);
      setProfile(null);
      loadVersion.current++;
      setBooks([]);
      setPublications([]);
      await reload();
    }
  }
  return (
    <C.Provider
      value={{
        books,
        publications,
        user,
        role,
        profile,
        refreshProfile,
        loading,
        error,
        reload,
        login,
        logout,
        notice,
        preview: !client,
      }}
    >
      {children}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button onClick={() => setToast("")} aria-label={t("common.dismissNotice")}>
            ×
          </button>
        </div>
      )}
    </C.Provider>
  );
}
