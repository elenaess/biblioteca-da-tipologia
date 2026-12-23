// Narrow compatibility layer for the isolated migration preview.
// No Supabase network requests are made by this client. Unsupported operations
// fail closed; the Worker exposes only fixed, published/owner-scoped endpoints.
import type { SupabaseClient } from "@supabase/supabase-js";

type Result = {data: any; error: Error | null};
const ok=(data: any): Result=>({data,error:null});
const fail=(message="Recurso indisponível na prévia de migração."): Result=>({data:null,error:new Error(message)});
const uPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function createMigrationClient(configText: string, origin=window.location.origin, fetcher: typeof fetch=fetch, memberWrites=false, communityEnabled=false, adminEnabled=false, authExtended=false, discordEnabled=false, serafinaEnabled=false): SupabaseClient {
  const base=new URL(origin).origin;
  const endpoint=(path: string)=>base+"/v1/"+path;
  const encoded=(s: string)=>encodeURIComponent(s);
  const fileURL=(bucket: string,path: string)=>endpoint("catalog/"+bucket+"/"+path.split("/").map(encoded).join("/"));
  let firebase: Promise<{auth: any; sdk: any}> | undefined;
  let current: any=null;
  let currentIdentity:any=null;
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
      const auth=sdk.getAuth(app.initializeApp(config));
      if(discordEnabled&&new URLSearchParams(window.location.hash.split("?")[1]||"").get("discord")==="1"){
        try{
          const response=await fetcher(endpoint("auth/discord/finish"),{method:"POST",credentials:"same-origin"});
          if(!response.ok)throw await responseError(response);
          const {customToken}=await response.json();
          if(typeof customToken!=="string")throw new Error("Token Discord inválido.");
          await sdk.signInWithCustomToken(auth,customToken);
          window.history.replaceState(null,"",window.location.pathname+window.location.search+"#/conta");
        }catch{window.location.hash="/conta?discord=error";}
      }
      return {auth,sdk};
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
    return Object.assign(new Error(message),{code,status:response.status});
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
    if(!meCache||meCache.token!==token)meCache={token,promise:(async()=>{
      try{return await get("me",token);}
      catch(error){
        if(!authExtended||(error as any)?.status!==401||!user.providerData?.some((p:any)=>p.providerId==="google.com"))throw error;
        const response=await fetcher(endpoint("auth/register"),{method:"POST",credentials:"omit",headers:{Authorization:"Bearer "+token}});
        if(!response.ok)throw await responseError(response);
        return get("me",token);
      }
    })().catch(error=>{if(meCache?.token===token)meCache=undefined;throw error;})};
    const me=await meCache.promise;
    if((me.firebaseUid||me.uid)!==user.uid||!uPattern.test(me.uid))throw new Error("Identidade migrada não confirmada.");
    return me;
  }
  async function isEditor(){
    if(!adminEnabled||!current)return false;
    try{return ["admin","owner"].includes((await identity()).role);}catch{return false;}
  }
  async function adminGet(path:string){
    if(!current||!await isEditor())throw new Error("Área administrativa restrita.");
    return get("admin/"+path,await current.getIdToken());
  }
  async function signAdminFiles(bucket:string,paths:string[]){
    if(!paths.length)return [];
    return (await write("admin/assets/sign","POST",{items:paths.map(path=>({bucket,path}))})).items;
  }
  function asUser(user:any){
    return user&&currentIdentity?{id:currentIdentity.uid,email:user.email||undefined,app_metadata:{provider:currentIdentity.provider||"google"},user_metadata:{full_name:currentIdentity.profile?.display_name||user.displayName||"",avatar_url:currentIdentity.profile?.avatar_url||user.photoURL||null},aud:"authenticated",created_at:user.metadata?.creationTime||""}:null;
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
            const me=user?await identity(user):null;
            if(disposed||id!==sequence)return;
            current=user;currentIdentity=me;
            if(!user)meCache=undefined;
            callback(user?"SIGNED_IN":"INITIAL_SESSION",user?{user:asUser(user)}:null);
          }catch{
            if(disposed||id!==sequence)return;
            current=null;currentIdentity=null;meCache=undefined;
            callback("SIGNED_OUT",null);
          }
        });
      }).catch(()=>{if(!disposed)callback("INITIAL_SESSION",null);});
      return {data:{subscription:{unsubscribe(){disposed=true;unsubscribe?.();}}}};
    },
    async getUser(){return {data:{user:asUser(current)},error:null};},
    async getSession(){return {data:{session:current?{user:asUser(current),access_token:await current.getIdToken()}:null},error:null};},
    async signInWithOAuth({provider}:{provider:string}){
      if(provider==="discord"){
        if(!discordEnabled)return fail("Discord será habilitado após a migração do OAuth.");
        try{
          const response=await fetcher(endpoint("auth/discord/start"),{method:"POST",credentials:"same-origin"});
          if(!response.ok)throw await responseError(response);
          const {url}=await response.json();const target=new URL(url);
          if(target.origin!=="https://discord.com"||target.pathname!=="/oauth2/authorize")throw new Error("Endereço OAuth inválido.");
          window.location.assign(target.href);return ok(null);
        }catch(e){return fail(e instanceof Error?e.message:"Falha ao iniciar o Discord.");}
      }
      if(provider!=="google")return fail();
      try{
        const {sdk,auth}=await firebaseSetup();
        const result=await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider());
        try{currentIdentity=await identity(result.user);current=result.user;return ok({user:asUser(current)});}
        catch{await sdk.signOut(auth);current=null;currentIdentity=null;meCache=undefined;return fail("A conta ainda não foi reconhecida no banco migrado.");}
      }catch(e){return fail(e instanceof Error?e.message:"Falha no Login Google.");}
    },
    async signInWithIdToken(){return fail("Utilize o Login Google do Firebase.");},
    async signOut(){
      try{if(firebase){const {sdk,auth}=await firebase;await sdk.signOut(auth);}current=null;currentIdentity=null;meCache=undefined;return ok(null);}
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
      upsert(value:unknown){operation="upsert";payload=value;return builder;},delete(){operation="delete";return builder;},
      in(){invalid=true;return builder;},is(){invalid=true;return builder;},ilike(){invalid=true;return builder;},
      async then(resolve:(value:Result)=>any,reject?:(reason:unknown)=>any){
        let result:Result;
        try{
          if(invalid)result=fail();
          else if(operation){
            if(!memberWrites||!current||(operation!=="delete"&&(!payload||typeof payload!=="object"||Array.isArray(payload))))throw new Error("Operação não habilitada na prévia.");
            let data:any;
            if(serafinaEnabled&&table==="serafina_chats"&&operation==="upsert"&&filters.size===0&&payload.user_id===currentIdentity?.uid&&Array.isArray(payload.messages)){
              data=await write("me/serafina","PUT",{messages:payload.messages});
            }else if((table==="books"||table==="publications")&&operation==="upsert"&&filters.size===0&&uPattern.test(payload.id||"")&&await isEditor()){
              data=await write("admin/"+table+"/"+encoded(payload.id),"PUT",payload);
            }else if((table==="books"||table==="publications"||table==="book_readers")&&operation==="delete"&&filters.size===1&&uPattern.test(String(filters.get(table==="book_readers"?"book_id":"id")||""))&&await isEditor()){
              data=await write("admin/"+(table==="book_readers"?"readers":table)+"/"+encoded(String(filters.get(table==="book_readers"?"book_id":"id"))),"DELETE");
            }else if(table==="profiles"&&operation==="update"&&filters.size===1&&filters.get("id")===currentIdentity?.uid&&Object.keys(payload).length===1&&typeof payload.display_name==="string"){
              data=await write("me/profile","PATCH",{display_name:payload.display_name});
            }else if(table==="comments"&&operation==="insert"&&filters.size===0&&payload.user_id===currentIdentity?.uid&&typeof payload.body==="string"){
              const book=typeof payload.book_id==="string"&&uPattern.test(payload.book_id),pub=typeof payload.publication_id==="string"&&uPattern.test(payload.publication_id);
              if(book===pub)throw new Error("Destino inválido.");
              data=await write("catalog/"+(book?"books/"+encoded(payload.book_id):"publications/"+encoded(payload.publication_id))+"/comments","POST",{body:payload.body});
            }else if(table==="reading_progress"&&operation==="upsert"&&filters.size===0&&payload.user_id===currentIdentity?.uid&&uPattern.test(payload.book_id||"")){
              const {revision,chapter_id,section_id,progress,chapter_progress,scroll_offset,updated_at}=payload;
              data=await write("me/progress/"+encoded(payload.book_id),"PUT",{revision,chapter_id,section_id,progress,chapter_progress,scroll_offset,updated_at});
            }else throw new Error("Operação de escrita indisponível.");
            result=ok(data);
          }
          else{
            const id=(column:string)=>String(filters.get(column)||"");
            const valid=(column:string)=>uPattern.test(id(column));
            let data:any;
            const editor=await isEditor();
            if(serafinaEnabled&&table==="serafina_chats"&&filters.size===1&&current&&id("user_id")===currentIdentity?.uid&&columns==="messages") data=await get("me/serafina",await current.getIdToken());
            else if(table==="books"&&filters.size===0) data=editor?await adminGet("books"):await get("catalog/books");
            else if(table==="books"&&filters.size===1&&valid("id")&&editor)data=await adminGet("books/"+encoded(id("id")));
            else if(table==="publications"&&filters.size===0&&columns!=="*") data=editor?await adminGet("publications"):await get("catalog/publications");
            else if(table==="publications"&&filters.size===1&&valid("id"))data=editor?await adminGet("publications/"+encoded(id("id"))):await get("catalog/publications/"+encoded(id("id")));
            else if(table==="book_readers"&&filters.size===1&&valid("book_id"))data=editor?await adminGet("readers/"+encoded(id("book_id"))):await get("catalog/books/"+encoded(id("book_id"))+"/reader");
            else if(table==="book_chapters"&&filters.size===2&&valid("book_id")&&id("id").length>0)data=editor?await adminGet("readers/"+encoded(id("book_id"))+"/chapters/"+encoded(id("id"))):await get("catalog/books/"+encoded(id("book_id"))+"/chapters/"+encoded(id("id")));
            else if(table==="comments"&&filters.size===1&&(valid("book_id")||valid("publication_id"))){
              data=valid("book_id")?await get("catalog/books/"+encoded(id("book_id"))+"/comments"):await get("catalog/publications/"+encoded(id("publication_id"))+"/comments");
            }else if(table==="profiles"&&filters.size===1&&current&&id("id")===currentIdentity?.uid)data=(await identity()).profile;
            else if(table==="reading_progress"&&filters.size===2&&current&&id("user_id")===currentIdentity?.uid&&valid("book_id")){
              data=await get("me/progress/"+encoded(id("book_id")),await current.getIdToken());
            }else throw new Error("Consulta indisponível na prévia.");
            if(mode!=="list"&&Array.isArray(data))data=data[0]??null;
            if(mode==="single"&&!data)throw new Error("Registro não encontrado.");
            result=ok(data);
          }
        }catch(e){result={data:null,error:e instanceof Error?e:new Error("Falha na prévia.")};}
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
    async createSignedUrl(path:string){
      try{if((bucket==="editorial-images"||bucket==="book-assets"||bucket==="library-files")&&await isEditor()){const items=await signAdminFiles(bucket,[path]);return ok(items[0]);}return signed(bucket,path);}catch(e){return fail(e instanceof Error?e.message:undefined);}
    },
    async createSignedUrls(paths:string[]){
      try{if((bucket==="editorial-images"||bucket==="book-assets"||bucket==="library-files")&&await isEditor())return ok(await signAdminFiles(bucket,paths));return ok(paths.map(path=>{const r=signed(bucket,path);return {path,signedUrl:r.data?.signedUrl,error:r.error};}));}catch(e){return fail(e instanceof Error?e.message:undefined);}
    },
    async upload(path:string,bytes:BodyInit,options:{contentType?:string}={}){
      try{if(!await isEditor()||!["library-files","editorial-images","book-assets"].includes(bucket)||!options.contentType)return fail();
        return ok(await write("admin/storage/"+bucket+"/"+path.split("/").map(encoded).join("/"),"PUT",bytes,options.contentType));
      }catch(e){return fail(e instanceof Error?e.message:undefined);}
    },async remove(){return fail();},async download(){return fail();}
  };}};
  const functions={async invoke(name:string,{body}:any={}){
    try{
      const editor=await isEditor();
      if(name==="book-storage"){
        if(body?.action==="read"&&uPattern.test(body.bookId||""))return ok(editor?await adminGet("books/"+encoded(body.bookId)+"/original"):{url:endpoint("catalog/books/"+encoded(body.bookId)+"/original")});
        if(editor&&body?.action==="delete"&&uPattern.test(body.bookId||""))return ok(await write("admin/books/"+encoded(body.bookId),"DELETE"));
        if(editor&&["status","diagnose"].includes(body?.action))return ok(await adminGet("storage/status"));
      }
      if(name==="editorial-storage"&&body?.action==="read"&&Array.isArray(body.paths)){
        return ok({items:editor?await signAdminFiles("editorial-images",body.paths):body.paths.map((path:string)=>{const r=signed("editorial-images",path);return {path,signedUrl:r.data?.signedUrl,error:r.error};})});
      }
      if(editor&&name==="editorial-storage"&&body?.action==="copy")return ok({verified:true});
      return fail();
    }catch(e){return fail(e instanceof Error?e.message:undefined);}
  }};
  async function rpc(name:string,args?:Record<string,unknown>){
    if(name==="claim_owner")return ok(null); // Never modify roles from the preview.
    if(name==="my_role"){try{const me=await identity();return ok(memberWrites?me.role:"member");}catch{return ok(null);}}
    if(adminEnabled&&current&&await isEditor()){
      try{
        if(name==="list_members")return ok(await adminGet("members"));
        if(name==="set_member_role"&&typeof args?.target_user==="string"&&uPattern.test(args.target_user)&&["admin","member"].includes(String(args.new_role)))return ok(await write("admin/members/"+encoded(args.target_user),"PATCH",{role:args.new_role}));
        if(name==="save_book_reader"&&typeof args?.p_book==="string"&&uPattern.test(args.p_book)&&Array.isArray(args.p_chapters)){
          const manifest=args.p_manifest as any,chapters=args.p_chapters;
          const stage=await write("admin/readers/"+encoded(args.p_book)+"/stage","POST",{revision:manifest.revision,format:manifest.format,metadata:manifest.metadata,toc:manifest.toc,chapters:manifest.chapters});
          const path="admin/reader-stages/"+encoded(stage.id);
          let batch:unknown[]=[],size=0;
          const flush=async()=>{if(batch.length){await write(path+"/chapters","PUT",batch);batch=[];size=0;}};
          for(const chapter of chapters){
            const n=new TextEncoder().encode(JSON.stringify(chapter)).length;
            if(batch.length>=16||size+n>1200000)await flush();
            batch.push(chapter);size+=n;
          }
          await flush();
          return ok(await write(path+"/finish","POST"));
        }
      }catch(e){return {data:null,error:e instanceof Error?e:new Error("Falha administrativa.")};}
    }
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
  return {from,storage,auth,functions,rpc,...(memberWrites?{migrationAvatar}: {}),...(communityEnabled?{migrationCommunityRequest}:{}),...(adminEnabled?{migrationAdminEnabled:true}:{})} as unknown as SupabaseClient;
}
