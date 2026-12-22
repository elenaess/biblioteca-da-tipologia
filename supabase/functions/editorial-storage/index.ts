import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";

const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json = (body: unknown, status=200) => new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const bucket = "editorial-images";
const pathValid = (p: unknown): p is string => typeof p === "string" && /^[a-f0-9-]{36}\.(png|jpe?g|webp)$/i.test(p);
const getR2 = () => {
  const account = Deno.env.get("R2_ACCOUNT_ID") || "";
  const name = Deno.env.get("R2_BUCKET") || "";
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID") || "";
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY") || "";
  if (!/^[a-f0-9]{32}$/i.test(account) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name) || !accessKeyId || !secretAccessKey) return null;
  return {client:new AwsClient({accessKeyId,secretAccessKey,region:"auto",service:"s3"}),base:"https://"+account+".r2.cloudflarestorage.com/"+name};
};
const sha = async (bytes:ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(b=>b.toString(16).padStart(2,"0")).join("");
Deno.serve(async req => {
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST") return json({error:"Método inválido."},405);
  try {
    const body = await req.json();
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const url = Deno.env.get("SUPABASE_URL")!;
    const pub = createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    const user = token ? (await pub.auth.getUser(token)).data.user : null;
    const db = user ? createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}}) : pub;
    const r2 = getR2();
    if(body.action==="read") {
      if(!Array.isArray(body.paths)||body.paths.length>100||!body.paths.every(pathValid)) return json({error:"Caminhos inválidos."},400);
      const paths = [...new Set<string>(body.paths)];
      // Supabase remains the authority for published/draft access. No R2 URL is issued without an RLS-authorised storage signature.
      const allowed = await db.storage.from(bucket).createSignedUrls(paths,3600);
      if(allowed.error) return json({error:"Não foi possível autorizar as imagens."},403);
      const result = (allowed.data || []).filter(x=>x.path && !x.error && x.signedUrl);
      if(!r2) return json({items:result});
      // List the private R2 prefix once. Missing objects still use Supabase until migration succeeds.
      const listed = await r2.client.fetch(r2.base+"?list-type=2&max-keys=1000&prefix=editorial-images%2F");
      if(!listed.ok) return json({items:result});
      const xml = await listed.text();
      // Object keys are strictly UUID + supported extension; no XML entity decoding is needed.
      const present = new Set(Array.from(xml.matchAll(/<Key>editorial-images\/([a-f0-9-]{36}\.(?:png|jpe?g|webp))<\/Key>/gi),m=>m[1]));
      const items = await Promise.all(result.map(async x=>{
        if(!present.has(x.path!)) return x;
        const signed = await r2.client.sign(new Request(r2.base+"/"+bucket+"/"+encodeURIComponent(x.path!)+"?X-Amz-Expires=900"),{aws:{signQuery:true}});
        return {...x,signedUrl:signed.url};
      }));
      return json({items});
    }
    if(!user) return json({error:"Entre na conta de administração."},401);
    const {data:role,error:roleError} = await db.rpc("my_role");
    if(roleError||role!=="owner") return json({error:"Apenas o proprietário pode migrar arquivos."},403);
    if(!r2) return json({error:"R2 não configurado."},503);
    if(body.action==="list") {
      const {data,error} = await db.storage.from(bucket).list("",{limit:100,offset:Number.isSafeInteger(body.offset) && body.offset>=0 ? body.offset:0,sortBy:{column:"name",order:"asc"}});
      if(error) return json({error:"Não foi possível listar as imagens."},502);
      return json({paths:(data||[]).map(x=>x.name).filter(pathValid),next:(data||[]).length===100});
    }
    if(body.action!=="copy" || !pathValid(body.path)) return json({error:"Ação inválida."},400);
    const path=body.path;
    const source = await db.storage.from(bucket).download(path);
    if(source.error || !source.data || !source.data.size || source.data.size>5*1024*1024) return json({error:"Original indisponível ou inválido."},409);
    const bytes=await source.data.arrayBuffer();
    const digest=await sha(bytes);
    const object=r2.base+"/"+bucket+"/"+encodeURIComponent(path);
    const existing=await r2.client.fetch(object);
    if(existing.ok) {
      if(await sha(await existing.arrayBuffer())!==digest) return json({error:"Objeto R2 divergente; preservado sem sobrescrever."},409);
      return json({verified:true,already:true});
    }
    if(existing.status!==404) return json({error:"Não foi possível verificar o R2."},502);
    const ext=path.split(".").pop()!.toLowerCase();
    const type=ext==="png"?"image/png":ext==="webp"?"image/webp":"image/jpeg";
    const put=await r2.client.fetch(object,{method:"PUT",headers:{"Content-Type":type,"Cache-Control":"private, max-age=900","If-None-Match":"*"},body:bytes});
    if(!put.ok && put.status!==412) return json({error:"Falha ao copiar a imagem."},502);
    const check=await r2.client.fetch(object);
    if(!check.ok || await sha(await check.arrayBuffer())!==digest) return json({error:"Falha na verificação SHA-256."},409);
    return json({verified:true});
  } catch {
    return json({error:"Falha no armazenamento editorial."},500);
  }
});
