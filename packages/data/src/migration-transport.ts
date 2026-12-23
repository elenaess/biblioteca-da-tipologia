// Fixed route compatibility for both browser and Android clients.
import type { SupabaseClient } from "@supabase/supabase-js";
type Result = {data: any; error: Error | null};
const ok=(data: any): Result=>({data,error:null});
const fail=(message="Recurso indisponível na migração."): Result=>({data:null,error:new Error(message)});
const uPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function createMigrationData(options:{
  origin:string;fetcher:typeof fetch;auth:any;getCurrent:()=>any;getIdentity:()=>any;
  identity:()=>Promise<any>;invalidate:()=>void;memberWrites:boolean;communityEnabled:boolean;adminEnabled:boolean;serafinaEnabled:boolean;native?:boolean;
}): SupabaseClient {
  const {origin,fetcher,auth,getCurrent,getIdentity,identity,invalidate,memberWrites,communityEnabled,adminEnabled,serafinaEnabled,native}=options;
  const base=new URL(origin).origin;
  const endpoint=(path:string)=>base+"/v1/"+path;
  const encoded=(s:string)=>encodeURIComponent(s);
  const fileURL=(bucket:string,path:string)=>endpoint("catalog/"+bucket+"/"+path.split("/").map(encoded).join("/"));
  async function responseError(response:Response){
    let message="API da Biblioteca: HTTP "+response.status,code="";
    try{const r=await response.json();if(typeof r?.error==="string")message=r.error;if(typeof r?.code==="string")code=r.code;}catch{}
    return Object.assign(new Error(message),{code,status:response.status});
  }
  async function get(path:string,token?:string){
    const response=await fetcher(endpoint(path),{credentials:"omit",headers:token?{Authorization:"Bearer "+token}:undefined});
    if(!response.ok)throw await responseError(response);return response.json();
  }
  async function write(path:string,method:string,payload?:unknown,contentType="application/json"){
    const user=getCurrent();
    if(!memberWrites||!user)throw new Error("Entre na sua conta para editar.");
    const headers:Record<string,string>={Authorization:"Bearer "+await user.getIdToken()};
    if(native)headers.Origin=base;
    if(payload!==undefined)headers["Content-Type"]=contentType;
    const response=await fetcher(endpoint(path),{method,credentials:"omit",headers,body:payload===undefined?undefined:contentType==="application/json"?JSON.stringify(payload):payload as BodyInit});
    if(!response.ok)throw await responseError(response);invalidate();return response.json();
  }
  async function isEditor(){
    if(!adminEnabled||!getCurrent())return false;
    try{return ["admin","owner"].includes((await identity()).role);}catch{return false;}
  }
  async function adminGet(path:string){
    if(!getCurrent()||!await isEditor())throw new Error("Área administrativa restrita.");
    return get("admin/"+path,await getCurrent().getIdToken());
  }
  async function signAdminFiles(bucket:string,paths:string[]){
    if(!paths.length)return [];
    return (await write("admin/assets/sign","POST",{items:paths.map(path=>({bucket,path}))})).items;
  }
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
            if(!memberWrites||!getCurrent()||(operation!=="delete"&&(!payload||typeof payload!=="object"||Array.isArray(payload))))throw new Error("Operação não habilitada na prévia.");
            let data:any;
            if(serafinaEnabled&&table==="serafina_chats"&&operation==="upsert"&&filters.size===0&&payload.user_id===getIdentity()?.uid&&Array.isArray(payload.messages)){
              data=await write("me/serafina","PUT",{messages:payload.messages});
            }else if(serafinaEnabled&&table==="serafina_chats"&&Array.isArray(payload.messages)&&columns==="updated_at"&&((operation==="insert"&&filters.size===0&&payload.user_id===getIdentity()?.uid)||(operation==="update"&&filters.size===2&&filters.get("user_id")===getIdentity()?.uid&&typeof filters.get("updated_at")==="string"))){
              const saved=await write("me/serafina","PUT",{messages:payload.messages,expectedUpdatedAt:operation==="insert"?null:filters.get("updated_at")});
              data={updated_at:saved.updated_at};
            }else if((table==="books"||table==="publications")&&operation==="upsert"&&filters.size===0&&uPattern.test(payload.id||"")&&await isEditor()){
              data=await write("admin/"+table+"/"+encoded(payload.id),"PUT",payload);
            }else if((table==="books"||table==="publications"||table==="book_readers")&&operation==="delete"&&filters.size===1&&uPattern.test(String(filters.get(table==="book_readers"?"book_id":"id")||""))&&await isEditor()){
              data=await write("admin/"+(table==="book_readers"?"readers":table)+"/"+encoded(String(filters.get(table==="book_readers"?"book_id":"id"))),"DELETE");
            }else if(table==="profiles"&&operation==="update"&&filters.size===1&&filters.get("id")===getIdentity()?.uid&&Object.keys(payload).length===1&&typeof payload.display_name==="string"){
              data=await write("me/profile","PATCH",{display_name:payload.display_name});
            }else if(table==="comments"&&operation==="insert"&&filters.size===0&&payload.user_id===getIdentity()?.uid&&typeof payload.body==="string"){
              const book=typeof payload.book_id==="string"&&uPattern.test(payload.book_id),pub=typeof payload.publication_id==="string"&&uPattern.test(payload.publication_id);
              if(book===pub)throw new Error("Destino inválido.");
              data=await write("catalog/"+(book?"books/"+encoded(payload.book_id):"publications/"+encoded(payload.publication_id))+"/comments","POST",{body:payload.body});
            }else if(table==="reading_progress"&&operation==="upsert"&&filters.size===0&&payload.user_id===getIdentity()?.uid&&uPattern.test(payload.book_id||"")){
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
            if(serafinaEnabled&&table==="serafina_chats"&&filters.size===1&&getCurrent()&&id("user_id")===getIdentity()?.uid&&["messages","messages,updated_at"].includes(columns)) data=await get("me/serafina",await getCurrent().getIdToken());
            else if(table==="books"&&filters.size===0) data=editor?await adminGet("books"):await get("catalog/books");
            else if(table==="books"&&filters.size===1&&valid("id")&&editor)data=await adminGet("books/"+encoded(id("id")));
            else if(table==="publications"&&filters.size===0&&columns!=="*") data=editor?await adminGet("publications"):await get("catalog/publications");
            else if(table==="publications"&&filters.size===1&&valid("id"))data=editor?await adminGet("publications/"+encoded(id("id"))):await get("catalog/publications/"+encoded(id("id")));
            else if(table==="book_readers"&&filters.size===1&&valid("book_id"))data=editor?await adminGet("readers/"+encoded(id("book_id"))):await get("catalog/books/"+encoded(id("book_id"))+"/reader");
            else if(table==="book_chapters"&&filters.size===2&&valid("book_id")&&id("id").length>0)data=editor?await adminGet("readers/"+encoded(id("book_id"))+"/chapters/"+encoded(id("id"))):await get("catalog/books/"+encoded(id("book_id"))+"/chapters/"+encoded(id("id")));
            else if(table==="comments"&&filters.size===1&&(valid("book_id")||valid("publication_id"))){
              data=valid("book_id")?await get("catalog/books/"+encoded(id("book_id"))+"/comments"):await get("catalog/publications/"+encoded(id("publication_id"))+"/comments");
            }else if(table==="profiles"&&filters.size===1&&getCurrent()&&id("id")===getIdentity()?.uid)data=(await identity()).profile;
            else if(table==="reading_progress"&&filters.size===2&&getCurrent()&&id("user_id")===getIdentity()?.uid&&valid("book_id")){
              data=await get("me/progress/"+encoded(id("book_id")),await getCurrent().getIdToken());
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
    if(adminEnabled&&getCurrent()&&await isEditor()){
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
    if(method==="GET")return get(path,getCurrent()?await getCurrent().getIdToken():undefined);
    return write(path,method,body);
  }
  return {from,storage,auth,functions,rpc,...(memberWrites?{migrationAvatar}: {}),...(communityEnabled?{migrationCommunityRequest}:{}),...(adminEnabled?{migrationAdminEnabled:true}:{})} as unknown as SupabaseClient;
}
