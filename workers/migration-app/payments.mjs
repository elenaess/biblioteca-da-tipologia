// Test-mode Stripe integration. The isolated preview must never create live payments.
import {verifiedUid} from "../migration-preview/index.mjs";
const amounts=new Set([250,500,1000,1500]);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const result=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
const configured=env=>/^(sk|rk)_test_[a-zA-Z0-9]+$/.test(env.STRIPE_TEST_SECRET_KEY||"");
async function boundedJSON(request){
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||"")||!request.body)return null;
  if(Number(request.headers.get("Content-Length"))>2048)return null;
  const reader=request.body.getReader();let n=0,text="";const decoder=new TextDecoder("utf-8",{fatal:true});
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2048){await reader.cancel();return null;}text+=decoder.decode(value,{stream:true});}
    return JSON.parse(text+decoder.decode());
  }catch{return null;}finally{reader.releaseLock();}
}
async function budget(env,uid){
  const day=new Date().toISOString().slice(0,10);
  return !!await env.DB.prepare(`INSERT INTO migration_payment_test_usage(day,user_id,request_count)
    SELECT ?,?,1 WHERE COALESCE((SELECT SUM(request_count) FROM migration_payment_test_usage WHERE day=?),0)<100
    ON CONFLICT(day,user_id) DO UPDATE SET request_count=request_count+1 WHERE request_count<20
    RETURNING request_count`).bind(day,uid,day).first();
}
async function idempotency(uid,requestId){
 const bytes=new TextEncoder().encode(uid+":"+requestId);
 return "bdt-stage-"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
}
export function createPaymentHandler(auth=verifiedUid,fetcher=fetch){
 return async function paymentHandler(request,env){
  const url=new URL(request.url);
  if(env.MIGRATION_READONLY!=="true"||env.MIGRATION_PAYMENTS!=="true")return result({error:"Not found"},404);
  if(url.pathname==="/v1/payments/status"&&request.method==="GET")return result({mode:"test",configured:configured(env)});
  if(url.pathname!=="/v1/payments/support")return result({error:"Not found"},404);
  if(request.method!=="POST")return result({error:"method_not_allowed"},405);
  if(request.headers.get("Origin")!==url.origin)return result({error:"origin_not_allowed"},403);
  const uid=await auth(request,env);
  if(!uid)return result({error:"sign_in_required"},401);
  const body=await boundedJSON(request);
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==3||
     !amounts.has(body.amount)||typeof body.requestId!=="string"||!uuid.test(body.requestId))return result({error:"invalid_amount"},400);
  if(body.mode!=="test")return result({error:"payment_mode_mismatch"},400);
  if(!configured(env))return result({error:"payment_unavailable"},503);
  if(!await budget(env,uid))return result({error:"payment_rate_limit"},429);
  const form=new URLSearchParams({amount:String(body.amount),currency:"brl",description:"TESTE - Apoio à Biblioteca da Tipologia",
    "payment_method_types[]":"card","metadata[project]":"biblioteca-da-tipologia","metadata[kind]":"migration_preview"});
  let response;
  try{
    response=await fetcher("https://api.stripe.com/v1/payment_intents",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),
      headers:{"Authorization":"Bearer "+env.STRIPE_TEST_SECRET_KEY,"Content-Type":"application/x-www-form-urlencoded",
        "Idempotency-Key":await idempotency(uid,body.requestId)},body:form
    });
  }catch{return result({error:"payment_provider_unavailable"},502);}
  if(!response.ok)return result({error:"payment_provider_rejected_request"},502);
  let payment;try{payment=await response.json();}catch{return result({error:"payment_provider_invalid_response"},502);}
  if(payment.livemode!==false||payment.amount!==body.amount||payment.currency!=="brl"||
    typeof payment.id!=="string"||!/^pi_[a-zA-Z0-9]+$/.test(payment.id)||
    typeof payment.client_secret!=="string"||!payment.client_secret.startsWith(payment.id+"_secret_"))return result({error:"payment_provider_invalid_response"},502);
  // Never log, cache, or store the Stripe client secret.
  return result({clientSecret:payment.client_secret});
 };
}
export const paymentHandler=createPaymentHandler();
