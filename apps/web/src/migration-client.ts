// Narrow compatibility layer for the isolated migration preview.
// No Supabase network requests are made by this client. Unsupported operations
// fail closed; the Worker exposes only fixed, published/owner-scoped endpoints.
import type { SupabaseClient } from "@supabase/supabase-js";

type Result = {data: any; error: Error | null};
const ok=(data: any): Result=>({data,error:null});
const fail=(message="Recurso indisponível na prévia de migração."): Result=>({data:null,error:new Error(message)});
const uPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function createMigrationClient(configText: string, origin=window.location.origin, fetcher: typeof fetch=fetch, memberWrites=false, communityEnabled=false): SupabaseClient {
  const base=new URL(origin).origin;
  const endpoint=(path: string)=>base+"/v1/"+path;
  const encoded=(s: string)=>encodeURIComponent(s);
  const fileURL=(bucket: string,path: string)=>endpoint("catalog/"+bucket+"/"+path.split("/").map(encoded).join("/"));
  let firebase: Promise<{auth: any; sdk: any}> | undefined;
  let current: any=null;
  let meCache: {token: string; promise: Promise<any>} | undefined;
  async function firebaseSetup() {
    if(!configText)throw new Error("Configuração Firebase indisponível.");
    if(!firebase)firebase=(async()=>{
      const config=JSON.parse(configText);
      if(!config.apiKey || !config.projectId || !config.authDomain || !config.appId)throw new Error("Configuração Firebase inválida.");
      // Pin the official CDN release rather than modifying the npm lockfile
      // for this isolated preview. The production migration can bundle the SDK.
      const appURL="https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
      const authURL="https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
      const [app,sdk]=await Promise.all([import(/* @vite-ignore */ appURL),import(/* @vite-ignore */ authURL)]);
      return {auth:sdk.getAuth(app.initializeApp(config)),sdk};
    })();
    return firebase;
  }
  async function get(path: string, token?: string) {
    const response=await fetcher(endpoint(path),{
      credentials:"omit",headers:token?{Authorization:"Bearer "+token}:undefined
    });
    if(!response.ok)throw await responseError(response);
    return response.json();
  }
  async function responseError(response:Response){
    let message="Prévia de migração: HTTP "+response.status,code="";
    try{const r=await response.json();if(typeof r?.error==="string")message=r.error;if(typeof r?.code==="string")code=r.code;}catch{}
    return Object.assign(new Error(message),{code});
  }
  async function write(path:string,method:string,payload?:unknown,contentType="application/json") {
    if(!memberWrites||!current)throw new Error("Entre com a conta migrada para editar.");
    const token=await current.getIdToken();
    const headers:Record<string,string>={Authorization:"Bearer "+token};
    if(payload!==undefined)headers["Content-Type"]=contentType;
    const response=await fetcher(endpoint(path),{
      method,credentials:"omit",headers,body:payload===undefined?undefined:contentType==="application/json"?JSON.stringify(payload):payload as BodyInit
    });
    if(!response.ok)throw await responseError(response);
    meCache=undefined;
    return response.json();
  }
  async function identity(user: any=current) {
    if(!user)throw new Error("Entre na sua conta.");
    const token=await user.getIdToken();
    if(!meCache||meCache.token!==token)meCache={token,promise:get("me",token).catch(error=>{meCache=undefined;throw error;})};
    const me=await meCache.promise;
    if(me.uid!==user.uid)throw new Error("Identidade migrada não confirmada.");
    return me;
  }
  function asUser(user:any){
    return user?{id:user.uid,email:user.email||undefined,app_metadata:{provider:"google"},user_metadata:{full_name:user.displayName||"",avatar_url:user.photoURL||null},aud:"authenticated",created_at:user.metadata?.creationTime||""}:null;
  }
  const auth={
    onAuthStateChange(callback:(event:string,session:any)=>void){
      let disposed=false,unsubscribe:(()=>void)|undefined,sequence=0;
      queueMicrotask(()=>{if(!disposed)callback("INITIAL_SESSION",null);});
      if(configText)void firebaseSetup().then(({sdk,auth})=>{
        if(disposed)return;
        unsubscribe=sdk.onAuthStateChanged(auth,async(user:any)=>{
          const id=++sequence;
          try{
            if(user)await identity(user);
            if(disposed||id!==sequence)return;
            current=user;
            if(!user)meCache=undefined;
            callback(user?"SIGNED_IN":"INITIAL_SESSION",user?{user:asUser(user)}:null);
          }catch{
            if(disposed||id!==sequence)return;
            current=null;meCache=undefined;
            callback("SIGNED_OUT",null);
          }
        });
      }).catch(()=>{if(!disposed)callback("INITIAL_SESSION",null);});
      return {data:{subscription:{unsubscribe(){disposed=true;unsubscribe?.();}}}};
    },
    async getUser(){return {data:{user:asUser(current)},error:null};},
    async getSession(){return {data:{session:current?{user:asUser(current),access_token:await current.getIdToken()}:null},error:null};},
    async signInWithOAuth({provider}:{provider:string}){
      if(provider!=="google")return fail("Discord será habilitado após a migração do OAuth.");
      try{
        const {sdk,auth}=await firebaseSetup();
        const result=await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider());
        try{await identity(result.user);current=result.user;return ok({user:asUser(current)});}
        catch{await sdk.signOut(auth);current=null;meCache=undefined;return fail("A conta ainda não foi reconhecida no banco migrado.");}
      }catch(e){return fail(e instanceof Error?e.message:"Falha no Login Google.");}
    },
    async signInWithIdToken(){return fail("Utilize o Login Google do Firebase.");},
    async signOut(){
      try{if(firebase){const {sdk,auth}=await firebase;await sdk.signOut(auth);}current=null;meCache=undefined;return ok(null);}
      catch{return fail("Não foi possível sair.");}
    }
  };
  function from(table:string){
    const filters=new Map<string,unknown>();let invalid=false,mode="list",columns="",operation="",payload:any;
    const builder={
      select(fields="*"){columns=fields;return builder;},
      eq(key:string,value:unknown){filters.set(key,value);return builder;},
      order(){return builder;},
      limit(){return builder;},
      single(){mode="single";return builder;},
      maybeSingle(){mode="maybe";return builder;},
      insert(value:unknown){operation="insert";payload=value;return builder;},update(value:unknown){operation="update";payload=value;return builder;},
      upsert(value:unknown){operation="upsert";payload=value;return builder;},delete(){invalid=true;return builder;},
      in(){invalid=true;return builder;},is(){invalid=true;return builder;},ilike(){invalid=true;return builder;},
      async then(resolve:(value:Result)=>any,reject?:(reason:unknown)=>any){
        let result:Result;
        try{
          if(invalid)result=fail();
          else if(operation){
            if(!memberWrites||!current||!payload||typeof payload!=="object"||Array.isArray(payload))throw new Error("Operação não habilitada na prévia.");
            let data:any;
            if(table==="profiles"&&operation==="update"&&filters.size===1&&filters.get("id")===current.uid&&Object.keys(payload).length===1&&typeof payload.display_name==="string"){
              data=await write("me/profile","PATCH",{display_name:payload.display_name});
            }else if(table==="comments"&&operation==="insert"&&filters.size===0&&payload.user_id===current.uid&&typeof payload.body==="string"){
              const book=typeof payload.book_id==="string"&&uPattern.test(payload.book_id),pub=typeof payload.publication_id==="string"&&uPattern.test(payload.publication_id);
              if(book===pub)throw new Error("Destino inválido.");
              data=await write("catalog/"+(book?"books/"+encoded(payload.book_id):"publications/"+encoded(payload.publication_id))+"/comments","POST",{body:payload.body});
            }else if(table==="reading_progress"&&operation==="upsert"&&filters.size===0&&payload.user_id===current.uid&&uPattern.test(payload.book_id||"")){
              const {revision,chapter_id,section_id,progress,chapter_progress,scroll_offset,updated_at}=payload;
              data=await write("me/progress/"+encoded(payload.book_id),"PUT",{revision,chapter_id,section_id,progress,chapter_progress,scroll_offset,updated_at});
            }else throw new Error("Operação de escrita indisponível.");
            result=ok(data);
          }
          else{
            const id=(column:string)=>String(filters.get(column)||"");
            const valid=(column:string)=>uPattern.test(id(column));
            let data:any;
            if(table==="books"&&filters.size===0) data=await get("catalog/books");
            else if(table==="publications"&&filters.size===0&&columns!=="*") data=await get("catalog/publications");
            else if(table==="publications"&&filters.size===1&&valid("id"))data=await get("catalog/publications/"+encoded(id("id")));
            else if(table==="book_readers"&&filters.size===1&&valid("book_id"))data=await get("catalog/books/"+encoded(id("book_id"))+"/reader");
            else if(table==="book_chapters"&&filters.size===2&&valid("book_id")&&id("id").length>0)data=await get("catalog/books/"+encoded(id("book_id"))+"/chapters/"+encoded(id("id")));
            else if(table==="comments"&&filters.size===1&&(valid("book_id")||valid("publication_id"))){
              data=valid("book_id")?await get("catalog/books/"+encoded(id("book_id"))+"/comments"):await get("catalog/publications/"+encoded(id("publication_id"))+"/comments");
            }else if(table==="profiles"&&filters.size===1&&current&&id("id")===current.uid)data=(await identity()).profile;
            else if(table==="reading_progress"&&filters.size===2&&current&&id("user_id")===current.uid&&valid("book_id")){
              data=await get("me/progress/"+encoded(id("book_id")),await current.getIdToken());
            }else throw new Error("Consulta indisponível na prévia.");
            if(mode!=="list"&&Array.isArray(data))data=data[0]??null;
            if(mode==="single"&&!data)throw new Error("Registro não encontrado.");
            result=ok(data);
          }
        }catch(e){result=fail(e instanceof Error?e.message:undefined);}
        return Promise.resolve(result).then(resolve,reject);
      }
    };
    return builder;
  }
  function signed(bucket:string,path:string) {
    if(!["editorial-images","profile-photos","book-assets"].includes(bucket)||!path||path.split("/").some(x=>!x||x===".."||x==="."||x.includes("\\")))return fail();
    return ok({signedUrl:fileURL(bucket,path)+"?v=preview"});
  }
  const storage={from(bucket:string){return {
    getPublicUrl(path:string){return {data:{publicUrl:fileURL(bucket,path)}};},
    async createSignedUrl(path:string){return signed(bucket,path);},
    async createSignedUrls(paths:string[]){return ok(paths.map(path=>{const r=signed(bucket,path);return {path,signedUrl:r.data?.signedUrl,error:r.error};}));},
    async upload(){return fail();},async remove(){return fail();},async download(){return fail();}
  };}};
  const functions={async invoke(name:string,{body}:any={}){
    if(name==="book-storage"&&body?.action==="read"&&uPattern.test(body.bookId||""))return ok({url:endpoint("catalog/books/"+encoded(body.bookId)+"/original")});
    if(name==="editorial-storage"&&body?.action==="read"&&Array.isArray(body.paths)){
      return ok({items:body.paths.map((path:string)=>{const r=signed("editorial-images",path);return {path,signedUrl:r.data?.signedUrl,error:r.error};})});
    }
    return fail();
  }};
  async function rpc(name:string,args?:Record<string,unknown>){
    if(name==="claim_owner")return ok(null); // Never modify roles from the preview.
    if(name==="my_role"){try{const me=await identity();return ok(memberWrites?me.role:"member");}catch{return ok(null);}}
    if(name==="remove_comment"&&memberWrites&&typeof args?.comment_id==="string"&&uPattern.test(args.comment_id)){
      try{return ok(await write("me/comments/"+encoded(args.comment_id),"DELETE"));}catch(e){return fail(e instanceof Error?e.message:undefined);}
    }
    return fail();
  }
  async function migrationAvatar(bytes:ArrayBuffer,mime:string){
    await write("me/avatar","PUT",bytes,mime);
  }
  async function migrationCommunityRequest(path:string,method="GET",body?:unknown){
    if(!communityEnabled||!memberWrites||!path.startsWith("community/")||path.includes(".."))throw new Error("Comunidade indisponível.");
    if(method==="GET")return get(path,current?await current.getIdToken():undefined);
    return write(path,method,body);
  }
  return {from,storage,auth,functions,rpc,...(memberWrites?{migrationAvatar}: {}),...(communityEnabled?{migrationCommunityRequest}:{})} as unknown as SupabaseClient;
}
