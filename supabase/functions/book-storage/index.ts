import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";
import { listedObjectSize } from "../_shared/r2-object-size.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const mime: Record<string, string> = {
  pdf: "application/pdf", epub: "application/epub+zip",
  html: "text/html", md: "text/markdown", txt: "text/plain",
};
function validPath(path: unknown): path is string {
  if (typeof path !== "string") return false;
  const parts = path.split("/");
  if (parts.length !== 2 || !uuid.test(parts[0])) return false;
  const [name, ext, ...rest] = parts[1].split(".");
  return !rest.length && uuid.test(name) && Object.hasOwn(mime, ext);
}
function validSize(size: unknown): size is number {
  return typeof size === "number" && Number.isSafeInteger(size) && size > 0 && size <= 25 * 1024 * 1024;
}
function config() {
  const account = Deno.env.get("R2_ACCOUNT_ID") || "";
  const bucket = Deno.env.get("R2_BUCKET") || "";
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID") || "";
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY") || "";
  if (!/^[a-f0-9]{32}$/i.test(account) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !accessKeyId || !secretAccessKey) return null;
  return {
    client: new AwsClient({ accessKeyId, secretAccessKey, region: "auto", service: "s3" }),
    bucketUrl: "https://" + account + ".r2.cloudflarestorage.com/" + bucket,
    base: "https://" + account + ".r2.cloudflarestorage.com/" + bucket + "/books/",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Método inválido." }, 405);
  let stage = "request";
  try {
    const body = await req.json();
    stage = typeof body?.action === "string" && ["status", "diagnose", "prepare", "verify", "read", "delete"].includes(body.action) ? body.action : "request";
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    const publicClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    // Accept published reads from visitors. For privileged actions, validate the JWT with Auth,
    // then use that same user's RLS context and check their current role.
    const user = token ? (await publicClient.auth.getUser(token)).data.user : null;
    const db = user ? createClient(url, anon, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    }) : publicClient;
    const action = body?.action;
    if (action !== "read") {
      if (!user) return json({ error: "Entre em uma conta autorizada." }, 401);
      const { data: role, error } = await db.rpc("my_role");
      if (error || !["owner", "admin"].includes(role)) return json({ error: "Sem permissão." }, 403);
    }
    const r2 = config();
    if (action === "status") {
      if (!r2) return json({ available: false });
      const { error } = await db.from("books").select("file_provider").limit(1);
      return json({ available: !error });
    }
    if (!r2) return json({ error: "R2 não configurado. Confira Account ID, nome do bucket e as duas chaves S3." }, 503);
    if (action === "diagnose") {
      // Read-only check of bucket access. Do not return object names or signed URLs.
      const check = await r2.client.sign(new Request(r2.bucketUrl + "?list-type=2&max-keys=1&prefix=books%2F&X-Amz-Expires=60"), { aws: { signQuery: true } });
      const result = await fetch(check.url, { redirect: "error" });
      if (!result.ok) {
        const xml = await result.text();
        const code = xml.match(/<Code>([A-Za-z0-9_]+)<\/Code>/)?.[1] || "";
        return json({ error: "Teste de conexão R2: HTTP " + result.status + (code ? " (" + code + ")" : "") + ". Confira o bucket, a conta e as permissões do token." }, 502);
      }
      return json({ connected: true });
    }
    const objectUrl = (path: string) => r2.base + path.split("/").map(encodeURIComponent).join("/");

    if (action === "prepare" || action === "verify") {
      if (!validPath(body.path) || !validSize(body.size)) return json({ error: "Arquivo inválido." }, 400);
      const path = body.path;
      const { data: existing, error } = await db.from("books").select("id,file_provider")
        .eq("file_path", path).maybeSingle();
      if (error) return json({ error: "Não foi possível verificar o catálogo." }, 500);
      if (existing?.file_provider === "r2") return json({ error: "Use um novo arquivo para substituir o original." }, 409);
      const contentType = mime[path.split(".").pop()!];
      if (action === "prepare") {
        const signed = await r2.client.sign(new Request(objectUrl(path) + "?X-Amz-Expires=900", {
          method: "PUT", headers: { "Content-Type": contentType },
        }), { aws: { signQuery: true, allHeaders: true } });
        return json({ url: signed.url });
      }
      const check = await r2.client.sign(new Request(objectUrl(path) + "?X-Amz-Expires=60", { method: "HEAD" }), { aws: { signQuery: true } });
      const response = await fetch(check.url, { method: "HEAD", redirect: "error" });
      if (!response.ok)
        return json({ error: "Verificação do arquivo no R2 falhou (HEAD HTTP " + response.status + "). Confira as permissões de leitura e escrita do token." }, 409);
      let length = response.headers.get("content-length");
      // Some edge runtimes omit Content-Length on HEAD. Read the exact object's
      // stored size from S3 ListObjectsV2 instead of rejecting a valid upload.
      if (length === null || !/^\d+$/.test(length) || Number(length) === 0) {
        const key = "books/" + path;
        const query = new URLSearchParams({
          "list-type": "2", "max-keys": "1", prefix: key, "X-Amz-Expires": "60",
        });
        const signedList = await r2.client.sign(new Request(r2.bucketUrl + "?" + query.toString()), { aws: { signQuery: true } });
        const listed = await fetch(signedList.url, { redirect: "error" });
        if (!listed.ok)
          return json({ error: "Não foi possível consultar o tamanho do arquivo no R2 (ListObjectsV2 HTTP " + listed.status + ")." }, 409);
        const xml = await listed.text();
        const size = listedObjectSize(xml, key);
        if (size === null)
          return json({ error: "O arquivo enviado não foi localizado na listagem do R2 ou seu tamanho está indisponível." }, 409);
        length = String(size);
      }
      if (Number(length) !== body.size)
        return json({ error: "O tamanho do arquivo no R2 não corresponde ao original. Esperado: " + body.size + " bytes; recebido: " + length + "." }, 409);
      return json({ verified: true });
    }

    if (action !== "read" && action !== "delete") return json({ error: "Ação inválida." }, 400);
    if (typeof body.bookId !== "string" || !uuid.test(body.bookId)) return json({ error: "Ficha inválida." }, 400);
    // RLS exposes only published records to visitors, and drafts to editors.
    const { data: book, error } = await db.from("books").select("id,source_type,file_provider,file_path")
      .eq("id", body.bookId).maybeSingle();
    if (error || !book || book.source_type !== "upload" || book.file_provider !== "r2" || !validPath(book.file_path))
      return json({ error: "Original não encontrado." }, 404);
    const path = book.file_path;
    if (action === "read") {
      const signed = await r2.client.sign(new Request(objectUrl(path) + "?X-Amz-Expires=900"), { aws: { signQuery: true } });
      return json({ url: signed.url });
    }

    const { error: deleteError } = await db.from("books").delete().eq("id", book.id)
      .eq("file_provider", "r2").eq("file_path", path).select("id").single();
    if (deleteError) return json({ error: "Não foi possível excluir a ficha." }, 409);
    // Only explicitly deleted books reach this point. A failed cleanup is reported,
    // rather than silently claiming that the physical file was removed.
    const failed: string[] = [];
    try {
      const result = await r2.client.fetch(objectUrl(path), { method: "DELETE" });
      if (!result.ok && result.status !== 404) failed.push("R2");
    } catch { failed.push("R2"); }
    try {
      const { error } = await db.storage.from("library-files").remove([path]);
      if (error) failed.push("Supabase");
    } catch { failed.push("Supabase"); }
    return json({ warning: failed.length ? "Ficha excluída; limpeza manual em " + failed.join(" e ") + ": " + path : null });
  } catch {
    console.error("book-storage failed at", stage);
    return json({ error: "Não foi possível concluir a etapa " + stage + " do armazenamento. Confira a configuração e a conexão." }, 500);
  }
});
