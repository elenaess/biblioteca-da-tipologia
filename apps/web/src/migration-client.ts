// Narrow compatibility layer for the isolated migration preview.
// No Supabase network requests are made by this client. Unsupported operations
// fail closed; the Worker exposes only fixed, published/owner-scoped endpoints.
import { createMigrationData } from "../../../packages/data/src/migration-transport.ts";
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
  return createMigrationData({origin:base,fetcher,auth,getCurrent:()=>current,getIdentity:()=>currentIdentity,
    identity:()=>identity(),invalidate:()=>{meCache=undefined;},memberWrites,communityEnabled,adminEnabled,serafinaEnabled});
}
