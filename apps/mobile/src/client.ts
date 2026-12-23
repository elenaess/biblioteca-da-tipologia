import "react-native-url-polyfill/auto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Repository } from "../../../packages/data/src";
import { createMigrationData } from "../../../packages/data/src/migration-transport";

const stage="https://biblioteca-migration-app.eliseeo.workers.dev";
const official="https://bibliotecadatipologia.pages.dev";
export const backendOrigin=process.env.EXPO_PUBLIC_MIGRATION_API_URL===stage?stage:official;
const redirect=backendOrigin===stage?"bibliotecadatipologia-migration://auth/callback":"bibliotecadatipologia://auth/callback";
const storageKey=backendOrigin===stage?"bdt.firebase.preview":"bdt.firebase.production";
export const migrationCommunity=true;
const projectId="biblioteca-tipologia-45f62a";
type Saved={apiKey:string;firebaseUid:string;refreshToken:string};
let saved:Saved|null=null, token="", expires=0, me:any=null, generation=0;
let pending:Promise<void>|null=null, browserActive=false;
const listeners=new Set<(event:string,session:any)=>void>();
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const keyValid=(key:unknown)=>typeof key==="string"&&/^AIza[a-zA-Z0-9_-]{20,60}$/.test(key);
const validFlow=(value:unknown)=>typeof value==="string"&&/^[a-zA-Z0-9_-]{43}$/.test(value);
async function json(url:string,init?:RequestInit){
  const r=await fetch(url,init);if(!r.ok)throw Error("Não foi possível autenticar na Biblioteca ("+r.status+").");return r.json();
}
function post(path:string,body:unknown){
  return json(backendOrigin+path,{method:"POST",headers:{"Content-Type":"application/json",Origin:backendOrigin},body:JSON.stringify(body)});
}
function user(){return me?{id:me.uid,email:me.profile?.email,app_metadata:{provider:me.provider},user_metadata:{full_name:me.profile?.display_name||"",avatar_url:me.profile?.avatar_url||null},aud:"authenticated",created_at:me.profile?.created_at||""}:null;}
function session(){return me&&token?{user:user(),access_token:token,refresh_token:saved?.refreshToken||"",token_type:"bearer",expires_at:expires}:null;}
function emit(event:string){for(const listener of listeners)listener(event,session());}
async function identify(idToken:string,uid:string){
  const value=await json(backendOrigin+"/v1/me",{headers:{Authorization:"Bearer "+idToken}});
  if(value.firebaseUid!==uid||!uuid.test(value.uid))throw Error("Identidade não confirmada.");
  return value;
}
let storageQueue=Promise.resolve();
function persist(value:Saved|null){
  const job=storageQueue.catch(()=>{}).then(async()=>{if(value)await SecureStore.setItemAsync(storageKey,JSON.stringify(value));else await SecureStore.deleteItemAsync(storageKey);});
  storageQueue=job;return job;
}
async function install(value:Saved,idToken:string,seconds:unknown,epoch:number,event:string){
  if(typeof idToken!=="string"||!idToken||!value.refreshToken||!Number.isFinite(Number(seconds))||Number(seconds)<=0)throw Error("Sessão inválida.");
  const identity=await identify(idToken,value.firebaseUid);
  if(epoch!==generation)throw Error("Sessão encerrada.");
  await persist(value);
  if(epoch!==generation)throw Error("Sessão encerrada.");
  saved=value;token=idToken;expires=Math.floor(Date.now()/1000)+Number(seconds);me=identity;emit(event);
}
async function refresh(value:Saved,epoch:number){
  const r=await json("https://securetoken.googleapis.com/v1/token?key="+encodeURIComponent(value.apiKey),{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=refresh_token&refresh_token="+encodeURIComponent(value.refreshToken)});
  if(r.user_id!==value.firebaseUid||typeof r.refresh_token!=="string")throw Error("Identidade inválida.");
  await install({...value,refreshToken:r.refresh_token},r.id_token,r.expires_in,epoch,"TOKEN_REFRESHED");
}
const initialized=(async()=>{
  const epoch=generation;
  try{
    const value=JSON.parse((await SecureStore.getItemAsync(storageKey))||"null");
    if(value&&keyValid(value.apiKey)&&typeof value.firebaseUid==="string"&&typeof value.refreshToken==="string")await refresh(value,epoch);
  }catch{/* No insecure fallback. An offline device can sign in again later. */}
})();
async function getToken(){
  await initialized;
  if(!saved||!me)throw Error("Entre na Biblioteca.");
  if(expires-Math.floor(Date.now()/1000)>90)return token;
  if(!pending){const value=saved,epoch=generation;pending=refresh(value,epoch).finally(()=>{pending=null;});}
  await pending;return token;
}
const auth={
  onAuthStateChange(cb:(event:string,s:any)=>void){listeners.add(cb);void initialized.then(()=>{if(listeners.has(cb))cb("INITIAL_SESSION",session());});return {data:{subscription:{unsubscribe(){listeners.delete(cb);}}}};},
  async getSession(){await initialized;try{await getToken();return {data:{session:session()},error:null};}catch{return {data:{session:null},error:null};}},
  async getUser(){const r=await this.getSession();return {data:{user:r.data.session?.user||null},error:null};},
  async signOut(){generation++;saved=null;token="";expires=0;me=null;emit("SIGNED_OUT");try{await persist(null);return {error:null};}catch{return {error:Error("Não foi possível limpar a sessão local.")};}},
  startAutoRefresh(){},stopAutoRefresh(){},
};
export const client=createMigrationData({origin:backendOrigin,fetcher:fetch,auth,getCurrent:()=>me?{getIdToken:getToken}:null,getIdentity:()=>me,identity:async()=>{const t=await getToken(),value=saved,epoch=generation;if(!value)throw Error("Entre na Biblioteca.");const next=await identify(t,value.firebaseUid);if(epoch!==generation)throw Error("Sessão encerrada.");me=next;return next;},invalidate:()=>{},memberWrites:true,communityEnabled:true,adminEnabled:false,serafinaEnabled:true,native:true});
export const repository=new Repository(client);
export async function loginMobile(provider:"google"|"discord"):Promise<"success"|"cancelled">{
  if(browserActive)return "cancelled";browserActive=true;
  try{
    await initialized;
    const epoch=++generation;
    const start=await post("/v1/auth/mobile/start",{provider});
    if(!validFlow(start.flow)||!validFlow(start.verifier)||start.redirectUri!==redirect||start.url!==backendOrigin+"/#/conta?mobile="+start.flow+"&provider="+provider)throw Error("Login inválido.");
    const result=await WebBrowser.openAuthSessionAsync(start.url,redirect);
    if(result.type!=="success")return "cancelled";
    if(result.url!==redirect+"?flow="+start.flow||epoch!==generation)throw Error("Retorno inválido.");
    const redeemed=await post("/v1/auth/mobile/redeem",{flow:start.flow,verifier:start.verifier});
    if(redeemed.projectId!==projectId||!keyValid(redeemed.apiKey)||typeof redeemed.firebaseUid!=="string"||typeof redeemed.customToken!=="string")throw Error("Identidade inválida.");
    const r=await json("https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key="+encodeURIComponent(redeemed.apiKey),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:redeemed.customToken,returnSecureToken:true})});
    if(r.localId!==redeemed.firebaseUid||typeof r.refreshToken!=="string")throw Error("Identidade inválida.");
    await install({apiKey:redeemed.apiKey,firebaseUid:redeemed.firebaseUid,refreshToken:r.refreshToken},r.idToken,r.expiresIn,epoch,"SIGNED_IN");
    return "success";
  }finally{browserActive=false;}
}
