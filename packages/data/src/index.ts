import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { avatarImageType } from "../../domain/src/avatar";
import type {
  Book,
  Publication,
  Comment,
  Role,
  Profile,
} from "../../domain/src/types";
import {
  validateComment,
  validatePdf,
  editorialImagePath,
} from "../../domain/src/index";
export type { Book, Publication, Comment, Role, Profile };
export function makeClient(
  url: string,
  key: string,
  options?: Parameters<typeof createClient>[2],
) {
  return url && key ? createClient(url, key, options) : null;
}
export class Repository {
  constructor(public client: SupabaseClient) {}
  private avatarCache = new Map<string, { url: string; expires: number }>();
  private async resolvedProfile(profile: Profile): Promise<Profile> {
    if (!profile.avatar_path) return profile;
    const cached = this.avatarCache.get(profile.avatar_path);
    if (cached && cached.expires > Date.now())
      return { ...profile, avatar_url: cached.url };
    const { data, error } = await this.client.storage
      .from("profile-photos")
      .createSignedUrl(profile.avatar_path, 3600);
    if (error) return profile;
    const url = data.signedUrl + "&v=" + Date.now();
    this.avatarCache.set(profile.avatar_path, {
      url,
      expires: Date.now() + 50 * 60 * 1000,
    });
    return { ...profile, avatar_url: url };
  }
  async uploadAvatar(bytes: ArrayBuffer) {
    const { mime, extension } = avatarImageType(bytes);
    const {
      data: { user },
      error: authError,
    } = await this.client.auth.getUser();
    if (authError || !user)
      throw new Error("Entre na sua conta para trocar a foto.");
    const isolated = (this.client as SupabaseClient & { migrationAvatar?: (bytes:ArrayBuffer,mime:string)=>Promise<void> }).migrationAvatar;
    if (isolated) {
      await isolated(bytes,mime);
      return this.profile(user.id);
    }
    const path = user.id + "/profile." + extension;
    const { error } = await this.client.storage
      .from("profile-photos")
      .upload(path, bytes, {
        contentType: mime,
        cacheControl: "0",
        upsert: true,
      });
    if (error) throw error;
    const { error: profileError } = await this.client
      .from("profiles")
      .update({ avatar_path: path })
      .eq("id", user.id);
    if (profileError) throw profileError;
    this.avatarCache.delete(path);
    return this.profile(user.id);
  }
  private get imageBase() {
    return this.client.storage.from("editorial-images").getPublicUrl("").data
      .publicUrl;
  }
  private editorialSignedPaths = new Map<string, string>();
  private canonicalImage(value: string) {
    const path = this.editorialSignedPaths.get(value) || editorialImagePath(value, this.imageBase);
    return path ? this.imageBase + path : value;
  }
  private canonicalHtml(html: string) {
    return html.replace(
      /\bsrc=(["'])(.*?)\1/g,
      (_match, quote, url) => "src=" + quote + this.canonicalImage(url) + quote,
    );
  }
  private async r2EditorialUrls(paths: string[]) {
    const urls = new Map<string, string>();
    try {
      const { data, error } = await this.client.functions.invoke("editorial-storage", {body:{action:"read",paths}});
      if (!error && Array.isArray(data?.items)) for (const item of data.items) {
        if (paths.includes(item.path) && typeof item.signedUrl === "string" && !item.error) {
          urls.set(item.path, item.signedUrl);
          this.editorialSignedPaths.set(item.signedUrl, item.path);
        }
      }
    } catch { /* Original Supabase fallback remains available. */ }
    return urls;
  }
  private async signedImage(value: string) {
    const path = this.editorialSignedPaths.get(value) || editorialImagePath(value, this.imageBase);
    if (!path) return value;
    const migrated = (await this.r2EditorialUrls([path])).get(path);
    if (migrated) return migrated;
    const { data, error } = await this.client.storage
      .from("editorial-images")
      .createSignedUrl(path, 3600);
    if (error) throw error;
    return data.signedUrl;
  }
  private async signedHtml(html: string) {
    const urls = [
      ...new Set(
        Array.from(html.matchAll(/\bsrc=["']([^"']+)["']/g), (m) => m[1]),
      ),
    ];
    const paths = [...new Set(urls.flatMap(url => {
      const path = this.editorialSignedPaths.get(url) || editorialImagePath(url, this.imageBase);
      return path ? [path] : [];
    }))];
    const migrated = new Map<string,string>();
    for (let i=0;i<paths.length;i+=100) for (const [path,url] of await this.r2EditorialUrls(paths.slice(i,i+100))) migrated.set(path,url);
    const pairs = await Promise.all(urls.map(async url => {
      const path = this.editorialSignedPaths.get(url) || editorialImagePath(url, this.imageBase);
      return [url, (path && migrated.get(path)) || await this.signedImage(url)] as const;
    }));
    const signed = new Map(pairs);
    return html.replace(
      /\bsrc=(["'])(.*?)\1/g,
      (_match, quote, url) => "src=" + quote + (signed.get(url) || url) + quote,
    );
  }
  async books() {
    const { data, error } = await this.client
      .from("books")
      .select("*")
      .order("title");
    if (error) throw error;
    const books = data as Book[];
    const paths = [...new Set(books.flatMap(book => {
      const path = book.cover_url && editorialImagePath(book.cover_url, this.imageBase);
      return path ? [path] : [];
    }))];
    const signed = new Map<string, string>();
    // One signing request per batch instead of a separate HTTP request per cover.
    await Promise.all(Array.from({ length: Math.ceil(paths.length / 100) }, async (_, index) => {
      const batch = paths.slice(index * 100, (index + 1) * 100);
      for (const [path, url] of await this.r2EditorialUrls(batch)) signed.set(path, url);
      const missing = batch.filter(path => !signed.has(path));
      if (!missing.length) return;
      try {
        const { data, error } = await this.client.storage.from("editorial-images").createSignedUrls(missing, 3600);
        if (error) throw error;
        for (const item of data || []) {
          if (item.path && item.signedUrl && !item.error) signed.set(item.path, item.signedUrl);
        }
      } catch {
        // Older servers or transient batch failures: fall back per cover, without
        // making the catalogue unavailable because an individual image failed.
      }
      await Promise.all(batch.filter(path => !signed.has(path)).map(async path => {
        try { signed.set(path, await this.signedImage(this.imageBase + path)); } catch {}
      }));
    }));
    return books.map(book => {
      const path = book.cover_url && editorialImagePath(book.cover_url, this.imageBase);
      return { ...book, cover_url: path ? signed.get(path) || null : book.cover_url };
    });
  }
  async publicationSummaries(): Promise<Omit<Publication, "html">[]> {
    const { data, error } = await this.client.from("publications")
      .select("id,title,kind,summary,topics,schools,author_name,published_at,status,source_url,created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  }

  async publication(id: string): Promise<Publication> {
    const { data, error } = await this.client.from("publications")
      .select("*").eq("id", id).single();
    if (error) throw error;
    return { ...data, html: await this.signedHtml(data.html) } as Publication;
  }

  async publications() {
    const { data, error } = await this.client
      .from("publications")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return Promise.all(
      (data as Publication[]).map(async (publication) => ({
        ...publication,
        html: await this.signedHtml(publication.html),
      })),
    );
  }
  async role() {
    const { data, error } = await this.client.rpc("my_role");
    if (error) throw error;
    return data as Role | null;
  }
  async profile(id: string) {
    const { data, error } = await this.client
      .from("profiles")
      .select("id,display_name,avatar_url,avatar_path")
      .eq("id", id)
      .single();
    if (error) throw error;
    return this.resolvedProfile(data as Profile);
  }
  async comments(kind: "book" | "publication", id: string) {
    const { data, error } = await this.client
      .from("comments")
      .select("*,profiles(id,display_name,avatar_url,avatar_path)")
      .eq(kind === "book" ? "book_id" : "publication_id", id)
      .order("created_at");
    if (error) throw error;
    const rows = data as unknown as Comment[];
    const profiles = new Map<string, Promise<Profile>>();
    for (const row of rows)
      if (row.profiles && !profiles.has(row.profiles.id))
        profiles.set(row.profiles.id, this.resolvedProfile(row.profiles));
    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        profiles: row.profiles ? await profiles.get(row.profiles.id)! : null,
      })),
    );
  }
  async addComment(kind: "book" | "publication", id: string, body: string) {
    const {
      data: { user },
    } = await this.client.auth.getUser();
    if (!user) throw new Error("Entre para comentar.");
    const { error } = await this.client.from("comments").insert({
      user_id: user.id,
      [kind === "book" ? "book_id" : "publication_id"]: id,
      body: validateComment(body),
    });
    if (error) throw error;
  }
  async deleteComment(id: string) {
    const { error } = await this.client.rpc("remove_comment", {
      comment_id: id,
    });
    if (error) throw error;
  }
  async deleteBook(id: string): Promise<string | null> {
    // Use the stored record, never the unsaved editor state.
    const { data: current, error: lookupError } = await this.client
      .from("books").select("*").eq("id", id).single();
    if (lookupError) throw lookupError;
    if (current.source_type === "upload" && current.file_provider === "r2") {
      const result = await this.r2Request<{ warning: string | null }>({ action: "delete", bookId: id });
      return result.warning;
    }
    const { data: removed, error } = await this.client
      .from("books").delete().eq("id", id).select("id").single();
    if (error || !removed) throw error || new Error("Livro não excluído.");
    // Database deletion cascades to comments, reader chapters and progress.
    // Do not delete shared editorial images or external Drive files.
    if (current.source_type === "upload" && current.file_path) {
      try {
        const { error: storageError } = await this.client.storage
          .from("library-files").remove([current.file_path]);
        if (storageError) throw storageError;
      } catch {
        return "Ficha excluída, mas o arquivo original precisa de limpeza manual: " + current.file_path;
      }
    }
    return null;
  }
  async deletePublication(id: string) {
    const { data, error } = await this.client
      .from("publications").delete().eq("id", id).select("id").single();
    if (error || !data) throw error || new Error("Publicação não excluída.");
  }
  async saveBook(book: Partial<Book>) {
    const { error } = await this.client.from("books").upsert({
      ...book,
      ...(book.cover_url
        ? { cover_url: this.canonicalImage(book.cover_url) }
        : {}),
    });
    if (error) throw error;
  }
  async uploadPdf(file: File, bookId: string) {
    await validatePdf(file);
    if (!/^[a-f0-9-]{36}$/.test(bookId)) throw new Error("Ficha inválida.");
    const file_path = bookId + "/" + crypto.randomUUID() + ".pdf";
    const { error } = await this.client.storage
      .from("library-files")
      .upload(file_path, file, {
        contentType: "application/pdf",
        upsert: false,
      });
    if (error) throw error;
    return { file_path, file_name: file.name, file_size: file.size };
  }
  private async r2Request<T>(body: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.functions.invoke("book-storage", { body });
    if (error) {
      const stage = String(body.action || "request");
      // Supabase wraps non-2xx replies in FunctionsHttpError; preserve our safe server diagnostic.
      const context = (error as { context?: Response }).context;
      let detail = "";
      if (context && typeof context.json === "function") {
        try {
          const payload = await context.json();
          if (typeof payload?.error === "string") detail = payload.error;
        } catch { /* response may not be JSON */ }
      }
      throw new Error("R2 (" + stage + "): " + (detail || (context?.status ? "HTTP " + context.status : "Falha de conexão com a função Supabase.")));
    }
    if (!data || data.error) throw new Error(data?.error || "Resposta inválida do armazenamento.");
    return data as T;
  }
  async testR2Connection() {
    await this.r2Request<{ connected: boolean }>({ action: "diagnose" });
  }
  async r2Available(): Promise<boolean> {
    try {
      const { available } = await this.r2Request<{ available: boolean }>({ action: "status" });
      return available === true;
    } catch { return false; }
  }
  private async putR2(path: string, bytes: Blob, mime: string) {
    if((this.client as SupabaseClient & {migrationAdminEnabled?:boolean}).migrationAdminEnabled){
      const {error}=await this.client.storage.from("library-files").upload(path,bytes,{contentType:mime,upsert:false});
      if(error)throw error;
      return;
    }
    const { url } = await this.r2Request<{ url: string }>({
      action: "prepare", path, size: bytes.size,
    });
    let response: Response;
    try {
      response = await fetch(url, {
        method: "PUT", headers: { "Content-Type": mime }, body: bytes,
      });
    } catch {
      throw new Error("R2 (PUT): falha de rede ou CORS. Confira o domínio autorizado nas configurações do bucket.");
    }
    if (!response.ok) {
      let code = "";
      try { code = (await response.text()).match(/<Code>([A-Za-z0-9_]+)<\/Code>/)?.[1] || ""; } catch { /* body unavailable */ }
      throw new Error("R2 (PUT): HTTP " + response.status + (code ? " (" + code + ")" : ""));
    }
    await this.r2Request({ action: "verify", path, size: bytes.size });
  }
  async migrateBookToR2(id: string) {
    const { data, error } = await this.client.from("books").select("*").eq("id", id).single();
    if (error) throw error;
    const book = data as Book;
    if (book.source_type !== "upload" || !book.file_path || book.file_provider !== "supabase")
      throw new Error("Este livro não possui um original no Supabase para copiar.");
    const { data: original, error: downloadError } = await this.client.storage
      .from("library-files").download(book.file_path);
    if (downloadError || !original) throw downloadError || new Error("Original indisponível.");
    if (original.size !== book.file_size) throw new Error("O tamanho do original diverge do catálogo.");
    const extension = book.file_path.split(".").pop() || "";
    const mime: Record<string, string> = {
      pdf: "application/pdf", epub: "application/epub+zip", html: "text/html",
      md: "text/markdown", txt: "text/plain",
    };
    if (!mime[extension]) throw new Error("Formato incompatível.");
    await this.putR2(book.file_path, original, mime[extension]);
    // Keep the original copy and path: reader revisions, IDs and progress stay valid.
    const { error: updateError } = await this.client.from("books")
      .update({ file_provider: "r2" }).eq("id", id)
      .eq("file_path", book.file_path).eq("file_provider", "supabase").select("id").single();
    if (updateError) throw updateError;
  }
  async uploadBook(file: File, bookId: string, format: string, provider: "supabase" | "r2" = "supabase") {
    if (
      !file.size ||
      file.size > 25 * 1024 * 1024 ||
      !/^[a-f0-9-]{36}$/.test(bookId)
    )
      throw Error("Use um arquivo de até 25 MB.");
    const formats: Record<string, [string, string]> = {
      pdf: ["pdf", "application/pdf"],
      epub: ["epub", "application/epub+zip"],
      html: ["html", "text/html"],
      markdown: ["md", "text/markdown"],
      txt: ["txt", "text/plain"],
    };
    const value = formats[format];
    if (!value) throw Error("Formato incompatível.");
    const file_path = bookId + "/" + crypto.randomUUID() + "." + value[0];
    if (provider === "r2") {
      await this.putR2(file_path, file, value[1]);
      return { file_path, file_name: file.name, file_size: file.size, file_provider: "r2" as const };
    }
    const { error } = await this.client.storage
      .from("library-files")
      .upload(file_path, file, { contentType: value[1], upsert: false });
    if (error) throw error;
    return { file_path, file_name: file.name, file_size: file.size };
  }
  async pdfUrl(book: Book) {
    if (book.source_type !== "upload" || !book.file_path)
      throw new Error("PDF indisponível.");
    if (book.file_provider === "r2") {
      const { url } = await this.r2Request<{ url: string }>({ action: "read", bookId: book.id });
      return url;
    }
    const { data, error } = await this.client.storage
      .from("library-files")
      .createSignedUrl(book.file_path, 3600);
    if (error) throw error;
    return data.signedUrl;
  }
  async savePublication(publication: Partial<Publication>) {
    const { error } = await this.client.from("publications").upsert({
      ...publication,
      ...(publication.html
        ? { html: this.canonicalHtml(publication.html) }
        : {}),
    });
    if (error) throw error;
  }
  async members() {
    const { data, error } = await this.client.rpc("list_members");
    if (error) throw error;
    return data as (Profile & { role: Role })[];
  }
  async setRole(id: string, role: "admin" | "member") {
    const { error } = await this.client.rpc("set_member_role", {
      target_user: id,
      new_role: role,
    });
    if (error) throw error;
  }
  async saveProfile(profile: Pick<Profile, "display_name">) {
    const {
      data: { user },
    } = await this.client.auth.getUser();
    if (!user) throw new Error("Entre na sua conta.");
    const { error } = await this.client
      .from("profiles")
      .update(profile)
      .eq("id", user.id);
    if (error) throw error;
  }
  async migrateEditorialToR2(progress: (done: number, total: number) => void) {
    const paths: string[] = [];
    for(let offset=0; ; offset+=100) {
      const {data,error} = await this.client.functions.invoke("editorial-storage",{body:{action:"list",offset}});
      if(error || !Array.isArray(data?.paths)) throw Error("R2 indisponível; confira a configuração.");
      paths.push(...data.paths);
      if(!data.next) break;
    }
    let done=0;
    progress(done,paths.length);
    for(const path of paths) {
      const {data,error} = await this.client.functions.invoke("editorial-storage",{body:{action:"copy",path}});
      if(error || data?.verified!==true) throw Error("Falha na cópia de imagem após "+done+" verificações. Os originais foram preservados; tente novamente.");
      progress(++done,paths.length);
    }
  }
  async uploadImage(file: File) {
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    )
      throw new Error("Use PNG, JPEG ou WebP de até 5 MB.");
    const ext = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
    const path = crypto.randomUUID() + "." + ext;
    const { error } = await this.client.storage
      .from("editorial-images")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    // Keep original in Supabase for rollback. Copy to R2 when owner credentials are available.
    try { await this.client.functions.invoke("editorial-storage",{body:{action:"copy",path}}); } catch {}
    return this.signedImage(this.imageBase + path);
  }
}

