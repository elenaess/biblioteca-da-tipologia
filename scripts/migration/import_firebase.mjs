// Run from a private machine with Application Default Credentials.
// This is deliberately NOT part of the application or production deploy.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function planUsers(input) {
  const uids = new Set(), emails = new Set(), subjects = new Set();
  if (!Array.isArray(input) || !input.length) throw Error('Empty or invalid import');
  return input.map(u => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.uid) || uids.has(u.uid)) throw Error('Invalid/duplicate UID');
    uids.add(u.uid);
    const providers = u.providerData || [];
    if (!Array.isArray(providers) || providers.length > 1) throw Error('Unsupported linked identity');
    // Discord-only users retain the original UID, but no email-based identity.
    // They require the future verified Discord OAuth/custom-token flow.
    if (!providers.length) return {uid:u.uid};
    const p = providers[0];
    const email = u.email?.trim().toLowerCase();
    if (p.providerId !== 'google.com' || typeof p.uid !== 'string' || !p.uid || subjects.has(p.uid) || !email || emails.has(email)) throw Error('Invalid/duplicate Google identity');
    subjects.add(p.uid); emails.add(email);
    return {uid:u.uid,email,emailVerified:u.emailVerified === true,providerData:[{providerId:'google.com',uid:p.uid,email}]};
  });
}
export function matches(existing, planned) {
  const actual = existing.providerData || [];
  const wanted = planned.providerData || [];
  return existing.uid === planned.uid &&
    (existing.email || '').toLowerCase() === (planned.email || '').toLowerCase() &&
    Boolean(existing.emailVerified) === Boolean(planned.emailVerified) &&
    !existing.disabled &&
    actual.length === wanted.length &&
    wanted.every(p=>actual.some(a=>a.providerId===p.providerId && a.uid===p.uid));
}
async function listAll(auth) {
  let token, users = [];
  do {
    const page = await auth.listUsers(1000, token);
    users = users.concat(page.users);
    token = page.pageToken;
  } while(token);
  return users;
}
async function main() {
  const [project,file,flag] = process.argv.slice(2);
  if (!project || !/^[a-z][a-z0-9-]{4,29}$/.test(project) || !file || (flag && flag !== '--apply')) throw Error('Usage: node import_firebase.mjs PROJECT_ID PRIVATE_JSON [--apply]');
  const planned = planUsers(JSON.parse(fs.readFileSync(file,'utf8')));
  console.log('Planned accounts:',planned.length,'Google:',planned.filter(u=>u.providerData).length,'Discord placeholders:',planned.filter(u=>!u.providerData).length);
  if (flag !== '--apply') {console.log('Dry run: no authentication or cloud writes.');return;}
  const { initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getAuth } = await import('firebase-admin/auth');
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) throw Error('Set GOOGLE_APPLICATION_CREDENTIALS to a local service-account JSON path');
  const sa=JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS,'utf8'));
  if (sa.project_id!==project) throw Error('Service account belongs to a different project');
  const auth=getAuth(initializeApp({projectId:project,credential:applicationDefault()}));
  const existing=await listAll(auth);
  const byUid=new Map(planned.map(u=>[u.uid,u]));
  for(const u of existing) {
    if(!byUid.has(u.uid) || !matches(u,byUid.get(u.uid))) throw Error('Project contains unexpected or differing account; no imports performed');
  }
  const known=new Set(existing.map(u=>u.uid));
  const pending=planned.filter(u=>!known.has(u.uid));
  // Intended for a new project not yet exposed to sign-ins; do not run concurrently.
  for(let i=0;i<pending.length;i+=1000){
    const result=await auth.importUsers(pending.slice(i,i+1000));
    if(result.failureCount) throw Error('Partial import: '+result.failureCount+' failed. Inspect Firebase privately and rerun only after resolving conflicts.');
  }
  const checked=await listAll(auth);
  if(checked.length!==planned.length || !checked.every(u=>byUid.has(u.uid)&&matches(u,byUid.get(u.uid)))) throw Error('Remote verification failed');
  console.log('Verified imported accounts:',checked.length,'UIDs and Google subjects preserved.');
}
if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e=>{console.error(e.code||e.message||'Import failed');process.exitCode=1;});
}
