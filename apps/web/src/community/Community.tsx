import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Bell, BookOpen, Check, ChevronRight, CircleUserRound, FileText, Flag, Heart, Link2, MessageCircle, MessageSquare, LoaderCircle, Pencil, Plus, Search, ShieldCheck, Trash2, UsersRound, X, BarChart3 } from "lucide-react";
import { useLibrary, repository } from "../context";
import { MAX_AVATAR_BYTES } from "../../../../packages/domain/src/avatar";
import { canManage } from "../../../../packages/domain/src";
import { useLocale } from "../i18n/LocaleContext";
import { useCommunityCopy } from "./copy";
import * as api from "./api";
import type { Draft, FeedMode, FeedPost, Kind, PublicProfile, Reply, Notification, Report } from "./api";
import { communityMarkdown } from "./markdown";
import "./community.css";

const ROOT="/comunidade";
const profileUrl=(p: { username: string })=>ROOT+"/perfil/"+encodeURIComponent(p.username);
const postUrl=(id:string)=>ROOT+"/post/"+encodeURIComponent(id);
const icons={post:MessageCircle,article:FileText,poll:BarChart3};
type Social = { me: PublicProfile|null; loading: boolean; reload: ()=>void; error: string; notifyError:(error:unknown)=>void; participate:()=>boolean };
const SocialContext=createContext<Social>(null!);
const useSocial=()=>useContext(SocialContext);
function Avatar({name,src,size=42}:{name?:string|null;src?:string|null;size?:number}){
  const [broken,setBroken]=useState(false);
  useEffect(()=>setBroken(false),[src]);
  return <span className="community-avatar" style={{width:size,height:size}} aria-hidden="true">{src&&/^https:\/\//i.test(src)&&!broken?<img src={src} alt="" onError={()=>setBroken(true)} referrerPolicy="no-referrer" loading="lazy"/>:<span>{(name||"?").trim().charAt(0).toUpperCase()||<CircleUserRound size={size/2}/>}</span>}</span>;
}
function Failure({message,retry}:{message:string;retry?:()=>void}){const c=useCommunityCopy();return <div className="community-state" role="status"><p>{message}</p>{retry&&<button className="community-quiet" onClick={retry}>{c("retry")}</button>}</div>;}
function Back(){const c=useCommunityCopy();return <Link className="back-link community-back" to={ROOT}><ArrowLeft size={16}/>{c("back")}</Link>;}
function Header({title,description,eyebrow,back=false}:{title:string;description?:string;eyebrow?:string;back?:boolean}){
  const c=useCommunityCopy();const {me}=useSocial();const {role,user}=useLibrary();const [unread,setUnread]=useState(0);
  useEffect(()=>{let current=true;setUnread(0);if(!me)return;const check=()=>void api.unreadCount(me.id).then(n=>{if(current)setUnread(n)}).catch(()=>{});check();const timer=setInterval(check,45000);return()=>{current=false;clearInterval(timer)};},[me?.id]);
  return <>{back&&<Back/>}<header className="community-heading"><div>{eyebrow&&<div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description&&<p>{description}</p>}</div><div className="community-header-actions">
    {canManage(role)&&<Link className="community-icon-button" to={ROOT+"/moderacao"} title={c("moderation")} aria-label={c("moderation")}><ShieldCheck size={20}/></Link>}
    {me&&<Link className="community-icon-button community-bell" to={ROOT+"/notificacoes"} title={c("notifications")} aria-label={c("notifications")}><Bell size={20}/>{unread>0&&<span className="community-unread">{Math.min(unread,99)}{unread>99?"+":""}</span>}</Link>}
    {user&&<Link className="community-quiet community-profile-link" to={me?profileUrl(me):ROOT+"/perfil/editar"}><CircleUserRound size={18}/><span>{me?c("myProfile"):c("activate")}</span></Link>}
  </div></header></>;
}

function ProfileIdentityEditor(){
  const c=useCommunityCopy();const {t,locale}=useLocale();
  const {user,profile,refreshProfile,notice}=useLibrary();
  const [name,setName]=useState(profile?.display_name||"");
  const [busy,setBusy]=useState(false);const [uploading,setUploading]=useState(false);
  const photoInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{setName(profile?.display_name||"")},[profile?.display_name,user?.id]);
  async function saveName(e:FormEvent){
    e.preventDefault();if(!repository||!user||busy||!name.trim())return;setBusy(true);
    try{await repository.saveProfile({display_name:name.trim()});await refreshProfile();notice(c("nameSaved"));}
    catch{notice(c("error"));}finally{setBusy(false);}
  }
  async function changePhoto(file?:File){
    if(!file||!repository||!user||uploading)return;setUploading(true);
    try{if(file.size>MAX_AVATAR_BYTES)throw new Error(t("account.photoHint"));await repository.uploadAvatar(await file.arrayBuffer());await refreshProfile();notice(c("photoSaved"));}
    catch(err){notice(locale !== "neo" && err instanceof Error?err.message:c("error"));}finally{setUploading(false);if(photoInput.current)photoInput.current.value="";}
  }
  return <section className="community-panel community-identity-editor">
    <div className="community-profile-preview">
      <div className="community-photo-wrap">
        <Avatar src={profile?.avatar_url} name={profile?.display_name} size={82}/>
        <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label={t("account.changePhoto")} disabled={uploading} onChange={e=>void changePhoto(e.target.files?.[0])}/>
        <button className="account-photo-edit" type="button" aria-label={t("account.changePhoto")} title={t("account.changePhoto")} aria-busy={uploading} disabled={uploading} onClick={()=>photoInput.current?.click()}>{uploading?<LoaderCircle className="account-spin" size={16}/>:<Pencil size={16}/>}</button>
      </div>
      <div><strong>{t("account.changePhoto")}</strong><p>{t("account.photoHint")}</p></div>
    </div>
    <form className="community-form" onSubmit={saveName}>
      <label>{t("account.displayName")}<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
      <div className="community-form-actions"><button className="community-quiet" type="submit" disabled={busy||!name.trim()||name.trim()===profile?.display_name}><Check size={16}/>{t("account.saveName")}</button></div>
      <small>{c("accountHint")}</small>
    </form>
  </section>;
}

function ProfileEditor(){
  const c=useCommunityCopy();const {user,notice}=useLibrary();const {me,loading,reload,notifyError,error}=useSocial();const navigate=useNavigate();
  const [username,setUsername]=useState("");const [bio,setBio]=useState("");const [typing,setTyping]=useState("");const [busy,setBusy]=useState(false);
  useEffect(()=>{setUsername(me?.username||"");setBio(me?.bio||"");setTyping(me?.typing||"");},[me?.id,me?.username,me?.bio,me?.typing]);
  if(!user)return <><Back/><Failure message={c("login")}/><Link className="community-primary" to="/conta">{c("signIn")}</Link></>;
  if(loading)return <Failure message={c("load")}/>;if(error)return <Failure message={error} retry={reload}/>;
  async function save(e:FormEvent){e.preventDefault();if(!user||busy)return;const normalized=username.trim().toLowerCase();if(!/^[a-z0-9_]{3,24}$/.test(normalized)){notice(c("invalid"));return;}setBusy(true);try{await api.saveProfile(user.id,normalized,bio,typing,!!me);reload();navigate(ROOT+"/perfil/"+normalized);}catch(err){notifyError(err);}finally{setBusy(false);}}
  async function remove(){if(!me||!window.confirm(c("deleteProfileConfirm")))return;setBusy(true);try{await api.deleteProfile(me.id);reload();navigate(ROOT);}catch(err){notifyError(err);}finally{setBusy(false);}}
  return <div className="community-narrow"><Header title={me?c("editProfile"):c("activate")} description={c("activateHint")} back/>
    <ProfileIdentityEditor/>
    <form className="community-panel community-form" onSubmit={save}>
      <label>{c("username")}<span className="community-handle-input"><span aria-hidden="true">@</span><input autoComplete="username" autoCapitalize="none" pattern="[a-z0-9_]{3,24}" minLength={3} maxLength={24} required value={username} onChange={e=>setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,""))}/></span><small>{c("usernameHint")}</small></label>
      <label>{c("typing")}<input value={typing} maxLength={80} placeholder="E7 · ILE · VLEF" onChange={e=>setTyping(e.target.value)}/></label>
      <label>{c("bio")}<textarea rows={4} maxLength={500} value={bio} onChange={e=>setBio(e.target.value)}/></label>
      <div className="community-form-actions"><Link className="community-quiet" to={ROOT}>{c("cancel")}</Link><button className="community-primary" disabled={busy} type="submit">{c("save")}</button></div>
      {me&&<button type="button" className="community-danger-link" disabled={busy} onClick={()=>void remove()}><Trash2 size={15}/>{c("deleteProfile")}</button>}
    </form>
  </div>;
}
function Composer({onPublished}:{onPublished:()=>void}){
  const c=useCommunityCopy();const {t}=useLocale();const {user,profile,notice}=useLibrary();const {me,loading,error,notifyError}=useSocial();
  const [kind,setKind]=useState<Kind|null>(null);const [title,setTitle]=useState("");const [body,setBody]=useState("");const [options,setOptions]=useState(["",""]);const [busy,setBusy]=useState(false);const [preview,setPreview]=useState(false);const editor=useRef<HTMLTextAreaElement>(null);
  if(loading)return null;
  if(!user)return <div className="community-join"><Avatar size={38}/><p>{c("login")}</p><Link to="/conta" className="community-primary">{c("signIn")}</Link></div>;
  if(error)return null;
  if(!me)return <div className="community-join"><Avatar name={profile?.display_name} src={profile?.avatar_url} size={38}/><p>{c("activateHint")}</p><Link to={ROOT+"/perfil/editar"} className="community-primary">{c("activate")}</Link></div>;
  function reset(){setKind(null);setTitle("");setBody("");setOptions(["",""]);setPreview(false);}
  function format(left:string,right=""){const e=editor.current;if(!e)return;const start=e.selectionStart,end=e.selectionEnd,selected=body.slice(start,end);setBody(body.slice(0,start)+left+selected+right+body.slice(end));requestAnimationFrame(()=>{e.focus();e.setSelectionRange(start+left.length,start+left.length+selected.length)});}
  async function publish(e:FormEvent){e.preventDefault();if(!kind||!me||busy)return;const selectedOptions=options.map(o=>o.trim());if((kind!=="post"&&!title.trim())||(kind!=="poll"&&!body.trim())||(kind==="poll"&&(selectedOptions.some(o=>!o)||new Set(selectedOptions.map(o=>o.toLowerCase())).size!==selectedOptions.length))){notice(c("invalid"));return;}setBusy(true);try{await api.publishPost(me.id,{kind,title,body,options});reset();notice(c("published"));onPublished();}catch(err){notifyError(err);}finally{setBusy(false);}}
  return <div className="community-composer community-panel">
    <div className="community-compose-head"><Avatar name={profile?.display_name} src={profile?.avatar_url}/><button type="button" className="community-compose-open" onClick={()=>setKind(kind||"post")}>{c("newPost")}</button></div>
    <div className="community-compose-types">{(["post","article","poll"] as Kind[]).map(k=>{const Icon=icons[k];return <button onClick={()=>{setKind(k);setPreview(false)}} type="button" key={k} aria-pressed={kind===k} className={kind===k?"active":""}><Icon size={18}/>{c(k)}</button>})}</div>
    {kind&&<form onSubmit={publish} className="community-form community-compose-form">
      {kind!=="post"&&<label>{c(kind==="poll"?"question":"articleTitle")}<input required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></label>}
      {kind==="article"&&<div className="community-format"><button type="button" className="community-quiet" onClick={()=>setPreview(false)} aria-pressed={!preview}>{c("write")}</button><button type="button" className="community-quiet" onClick={()=>setPreview(true)} aria-pressed={preview}>{c("preview")}</button>{!preview&&<><button type="button" onClick={()=>format("**","**")} aria-label={t("admin.bold")}><b>B</b></button><button type="button" onClick={()=>format("*","*")} aria-label={t("admin.italic")}><i>I</i></button><button type="button" onClick={()=>format("\n## ")} aria-label={t("admin.heading2")}>H2</button><button type="button" onClick={()=>format("\n> ")} aria-label={t("admin.quote")}>❝</button></>}</div>}
      {kind==="article"&&preview?<div className="community-markdown" data-no-i18n dangerouslySetInnerHTML={{__html:communityMarkdown(body)}}/>:<textarea ref={editor} aria-label={c(kind==="article"?"articleBody":kind==="poll"?"pollBody":"body")} required={kind!=="poll"} rows={kind==="article"?12:kind==="poll"?2:4} maxLength={kind==="article"?50000:kind==="poll"?1500:2800} value={body} placeholder={c(kind==="article"?"articleBody":kind==="poll"?"pollBody":"body")} onChange={e=>setBody(e.target.value)}/>}
      {kind==="poll"&&<div className="community-poll-edit">{options.map((option,i)=><div key={i}><input required aria-label={c("option")+" "+(i+1)} placeholder={c("option")+" "+(i+1)} value={option} maxLength={120} onChange={e=>setOptions(old=>old.map((o,index)=>index===i?e.target.value:o))}/>{options.length>2&&<button type="button" aria-label={c("remove")+" "+(i+1)} className="community-icon-button" onClick={()=>setOptions(old=>old.filter((_,index)=>index!==i))}><X size={17}/></button>}</div>)}{options.length<6&&<button className="community-quiet" type="button" onClick={()=>setOptions(old=>[...old,""])}><Plus size={16}/>{c("addOption")}</button>}</div>}
      <small className="community-muted">{c("readRules")}</small>
      <div className="community-form-actions"><button type="button" className="community-quiet" disabled={busy} onClick={reset}>{c("cancel")}</button><button className="community-primary" type="submit" disabled={busy}>{c(busy?"publishing":"publish")}</button></div>
    </form>}
  </div>;
}

function Author({post}:{post:FeedPost}){return <Link to={profileUrl(post)} className="community-author"><Avatar name={post.display_name} src={post.avatar_url}/><span><strong data-no-i18n>{post.display_name}</strong><small data-no-i18n>@{post.username}{post.typing&&<span> · {post.typing}</span>}</small></span></Link>;}
function PostCard({post,full=false,onDelete,onChange}:{post:FeedPost;full?:boolean;onDelete?:()=>void;onChange?:()=>void}){
  const c=useCommunityCopy();const {formatDate}=useLocale();const {role,notice}=useLibrary();const {me,participate,notifyError}=useSocial();const navigate=useNavigate();
  const [value,setValue]=useState(post);const [busy,setBusy]=useState(false);const [reporting,setReporting]=useState(false);const [reason,setReason]=useState("");const [editing,setEditing]=useState(false);const [body,setBody]=useState(post.body);const [title,setTitle]=useState(post.title);
  useEffect(()=>{setValue(post);setBody(post.body);setTitle(post.title)},[post]);
  const own=me?.id===value.author_id;const mayDelete=own||canManage(role);const total=value.vote_counts.reduce((sum,count)=>sum+Number(count),0);const Icon=icons[value.kind];
  async function like(){if(!participate()||!me||busy)return;setBusy(true);try{await api.toggleLike(value.id,me.id,value.liked);setValue(old=>({...old,liked:!old.liked,like_count:Math.max(0,Number(old.like_count)+(old.liked?-1:1))}));}catch(err){notifyError(err);}finally{setBusy(false);}}
  async function cast(choice:number){if(!participate()||!me||busy||value.my_vote!==null)return;setBusy(true);try{await api.vote(value.id,me.id,choice);setValue(old=>({...old,my_vote:choice,vote_counts:old.vote_counts.map((n,i)=>Number(n)+(i===choice-1?1:0))}));const refreshed=await api.getFeed("recent",me.id,undefined,value.id);if(refreshed.posts[0])setValue(refreshed.posts[0]);}catch(err){notifyError(err);}finally{setBusy(false);}}
  async function remove(){if(!window.confirm(c("deleteConfirm")))return;setBusy(true);try{await api.deletePost(value.id);if(full)navigate(ROOT);else onDelete?.();}catch(err){notifyError(err);}finally{setBusy(false);}}
  async function report(e:FormEvent){e.preventDefault();if(!me||busy||!reason.trim())return;setBusy(true);try{await api.reportPost(value.id,me.id,reason);setReporting(false);setReason("");notice(c("reportSent"));}catch(err){notifyError(err);}finally{setBusy(false);}}
  async function save(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);try{await api.editPost(value.id,value.kind==="post"?"":title,body);setEditing(false);setValue(old=>({...old,title,body}));onChange?.();}catch(err){notifyError(err);}finally{setBusy(false);}}
  async function share(){try{const url=new URL(window.location.href);url.hash=postUrl(value.id);await navigator.clipboard.writeText(url.toString());notice(c("copied"));}catch{notice(c("error"));}}
  return <article className={"community-post"+(full?" community-post-full":"")} aria-label={value.title||c(value.kind)}>
    <header className="community-post-head"><Author post={value}/><div className="community-post-meta"><span><Icon size={14}/>{c(value.kind)}</span><time dateTime={value.created_at}>{formatDate(value.created_at,{day:"numeric",month:"short"})}</time></div></header>
    {editing?<form className="community-form" onSubmit={save}>{value.kind==="article"&&<input required maxLength={180} aria-label={c("articleTitle")} value={title} onChange={e=>setTitle(e.target.value)}/>}<textarea rows={value.kind==="article"?12:4} required maxLength={value.kind==="article"?50000:2800} value={body} onChange={e=>setBody(e.target.value)}/><div className="community-form-actions"><button className="community-quiet" type="button" onClick={()=>setEditing(false)}>{c("cancel")}</button><button type="submit" disabled={busy} className="community-primary">{c("save")}</button></div></form>:<>
      {value.title&&<h2 data-no-i18n>{full?value.title:<Link to={postUrl(value.id)}>{value.title}</Link>}</h2>}
      {value.kind==="article"?(full?<div className="community-markdown" data-no-i18n dangerouslySetInnerHTML={{__html:communityMarkdown(value.body)}}/>:<><p className="community-body community-excerpt" data-no-i18n>{value.body.replace(/^[#>*_ -]+/gm,"")}</p><Link className="community-read" to={postUrl(value.id)}>{c("read")}<ArrowUpRight size={16}/></Link></>):value.body&&<p className="community-body" data-no-i18n>{value.body}</p>}
      {value.kind==="poll"&&<div className="community-poll">{value.poll_options.map((option,i)=>{const count=Number(value.vote_counts[i]||0);const percent=total?Math.round(count/total*100):0;return <button type="button" className={"community-poll-option"+(value.my_vote===i+1?" voted":"")} disabled={busy||value.my_vote!==null} aria-label={option+" — "+percent+"%"+(value.my_vote===i+1?" · "+c("voted"):"")} key={i} onClick={()=>void cast(i+1)}><span className="community-poll-bar" style={{width:percent+"%"}}/><span className="community-poll-text" data-no-i18n>{option}{value.my_vote===i+1&&<Check size={15}/>}</span><strong>{percent}%</strong></button>})}<span className="community-muted">{total} {c("votes")}</span></div>}
    </>}
    <div className="community-post-actions"><div className="community-actions-left"><button className={"community-action"+(value.liked?" liked":"")} aria-pressed={value.liked} aria-label={c("like")+" "+value.like_count} onClick={()=>void like()} disabled={busy}><Heart size={18} fill={value.liked?"currentColor":"none"}/><span>{value.like_count}</span></button>{full?<button className="community-action" aria-label={c("replies")+" "+value.reply_count} onClick={()=>document.getElementById("comments")?.scrollIntoView({behavior:"smooth"})}><MessageCircle size={18}/><span>{value.reply_count}</span></button>:<Link className="community-action" aria-label={c("replies")+" "+value.reply_count} to={postUrl(value.id)}><MessageCircle size={18}/><span>{value.reply_count}</span></Link>}<button className="community-action" title={c("share")} aria-label={c("share")} onClick={()=>void share()}><Link2 size={18}/></button></div><div className="community-actions-right">
      {own&&value.kind!=="poll"&&full&&<button className="community-action" title={c("edit")} aria-label={c("edit")} onClick={()=>{setTitle(value.title);setBody(value.body);setEditing(!editing)}}><Pencil size={17}/></button>}
      {mayDelete&&<button className="community-action" title={c("remove")} aria-label={c("remove")} disabled={busy} onClick={()=>void remove()}><Trash2 size={17}/></button>}
      {!own&&<button className="community-action" title={c("report")} aria-label={c("report")} onClick={()=>{if(participate())setReporting(!reporting)}}><Flag size={17}/></button>}
    </div></div>
    {reporting&&<form className="community-form community-report" onSubmit={report}><label>{c("reason")}<textarea rows={2} minLength={3} maxLength={500} required value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="community-form-actions"><button type="button" className="community-quiet" onClick={()=>setReporting(false)}>{c("cancel")}</button><button className="community-primary" type="submit" disabled={busy}>{c("report")}</button></div></form>}
  </article>;
}

function Feed({mode="recent",author,revision=0}:{mode?:FeedMode;author?:string;revision?:number}){
  const {user}=useLibrary();const c=useCommunityCopy();const [posts,setPosts]=useState<FeedPost[]>([]);const [more,setMore]=useState(false);const [busy,setBusy]=useState(true);const [failure,setFailure]=useState("");const request=useRef(0);
  async function load(append=false){const generation=++request.current;setBusy(true);setFailure("");try{const page=await api.getFeed(mode,user?.id,author,undefined,append?posts.at(-1):undefined);if(generation!==request.current)return;setPosts(old=>append?[...old,...page.posts.filter(p=>!old.some(x=>x.id===p.id))]:page.posts);setMore(page.more);}catch(err){if(generation===request.current)setFailure(c(api.errorKind(err)==="unavailable"?"unavailable":"error"));}finally{if(generation===request.current)setBusy(false);}}
  useEffect(()=>{setPosts([]);setMore(false);void load();return()=>{request.current++}},[mode,author,user?.id,revision]);
  return <div className="community-feed" aria-busy={busy}>
    {posts.map(p=><PostCard key={p.id+":"+ (user?.id||"guest")} post={p} onDelete={()=>setPosts(old=>old.filter(x=>x.id!==p.id))}/>)}
    {failure&&<Failure message={failure} retry={()=>void load(posts.length>0)}/>}
    {!failure&&!busy&&posts.length===0&&<Failure message={c(mode==="following"?"emptyFollowing":"empty")}/>}
    {busy&&<p className="community-loading" role="status">{c("load")}</p>}
    {!busy&&more&&!failure&&<button className="community-quiet community-load-more" onClick={()=>void load(true)}>{c("more")}</button>}
  </div>;
}
function Curated({compact=false}:{compact?:boolean}){
  const c=useCommunityCopy();const {publications}=useLibrary();const articles=publications.filter(p=>p.kind!=="base_text"&&p.status==="published");
  if(!articles.length)return null;
  return <section className={"community-curated"+(compact?" compact":"")}><h2><BookOpen size={17}/>{c("editorial")}</h2>{articles.map(p=><Link key={p.id} to={"/texto/"+p.id} className="community-curated-item"><span><span className="community-curated-tag">{c("curated")}</span><strong data-no-i18n>{p.title}</strong>{!compact&&p.summary&&<p data-no-i18n>{p.summary}</p>}</span><ArrowUpRight size={17}/></Link>)}</section>;
}
function PersonRow({person}:{person:PublicProfile}){return <Link to={profileUrl(person)} className="community-person"><Avatar name={person.account?.display_name} src={person.account?.avatar_url} size={36}/><span><strong data-no-i18n>{person.account?.display_name||person.username}</strong><small data-no-i18n>@{person.username}</small></span><ChevronRight size={16}/></Link>;}
function People(){const c=useCommunityCopy();const [query,setQuery]=useState("");const [people,setPeople]=useState<PublicProfile[]>([]);const [loaded,setLoaded]=useState(false);useEffect(()=>{let active=true;const timer=setTimeout(()=>void api.discoverProfiles(query).then(r=>{if(active){setPeople(r);setLoaded(true)}}).catch(()=>{}),query?250:0);return()=>{active=false;clearTimeout(timer)};},[query]);return <section className="community-people"><h2><UsersRound size={18}/>{c("people")}</h2><label className="community-search"><Search size={17}/><input aria-label={c("searchPeople")} placeholder={c("searchPeople")} value={query} maxLength={25} onChange={e=>setQuery(e.target.value.replace(/^@/,""))}/></label>{people.map(p=><PersonRow key={p.id} person={p}/>)}{loaded&&!people.length&&<p className="community-muted">{c("noPeople")}</p>}</section>;}
function FeedPage(){
  const c=useCommunityCopy();const [mode,setMode]=useState<FeedMode>("recent");const [revision,setRevision]=useState(0);
  return <><Header title={c("title")} eyebrow={c("eyebrow")} description={c("description")}/><div className="community-columns"><div className="community-main"><div className="community-tabs" role="tablist" aria-label={c("title")}>{(["recent","following","articles"] as FeedMode[]).map(m=><button key={m} type="button" role="tab" aria-selected={mode===m} onClick={()=>setMode(m)}>{c(m)}</button>)}</div><Composer onPublished={()=>{setMode("recent");setRevision(n=>n+1)}}/>{mode==="articles"&&<Curated/>}<Feed mode={mode} revision={revision}/></div><aside className="community-side"><People/>{mode!=="articles"&&<Curated compact/>}</aside></div></>;
}
function ProfilePage(){
  const {username}=useParams();const c=useCommunityCopy();const {user}=useLibrary();const {me,participate,notifyError}=useSocial();const [person,setPerson]=useState<PublicProfile|null>(null);const [stats,setStats]=useState({followers:0,following:0,followed:false});const [loading,setLoading]=useState(true);const [failed,setFailed]=useState(false);const [busy,setBusy]=useState(false);const [revision,setRevision]=useState(0);const [peopleMode,setPeopleMode]=useState<"followers"|"following"|null>(null);const [people,setPeople]=useState<PublicProfile[]>([]);const [peopleMore,setPeopleMore]=useState(false);
  useEffect(()=>{let active=true;setLoading(true);setFailed(false);setPerson(null);setPeopleMode(null);void api.getProfile(username||"").then(async p=>{if(!active)return;setPerson(p);if(p){const s=await api.profileStats(p.id,user?.id);if(active)setStats(s)}}).catch(()=>{if(active)setFailed(true)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[username,user?.id,revision]);
  useEffect(()=>{let active=true;setPeople([]);setPeopleMore(false);if(!person||!peopleMode)return;void api.followList(person.id,peopleMode).then(p=>{if(active){setPeople(p);setPeopleMore(p.length===30)}}).catch(notifyError);return()=>{active=false}},[person?.id,peopleMode,revision]);
  async function follow(){if(!person||!me||busy){participate();return;}setBusy(true);try{await api.toggleFollow(me.id,person.id,stats.followed);setStats(old=>({...old,followed:!old.followed,followers:Math.max(0,old.followers+(old.followed?-1:1))}));setPeopleMode(null);}catch(err){notifyError(err);}finally{setBusy(false);}}
  async function morePeople(){if(!person||!peopleMode||!people.length)return;try{const p=await api.followList(person.id,peopleMode,people.at(-1)?.id);setPeople(old=>[...old,...p]);setPeopleMore(p.length===30);}catch(err){notifyError(err);}}
  if(loading)return <><Back/><Failure message={c("load")}/></>;if(failed)return <><Back/><Failure message={c("error")} retry={()=>setRevision(n=>n+1)}/></>;if(!person)return <><Back/><Failure message={c("notFound")}/></>;
  return <div className="community-narrow"><Header title={c("publicProfile")} back/><section className="community-panel community-profile-card"><div className="community-profile-main"><Avatar name={person.account?.display_name} src={person.account?.avatar_url} size={90}/><div>{me?.id===person.id?<Link className="community-quiet" to={ROOT+"/perfil/editar"}><Pencil size={16}/>{c("editProfile")}</Link>:<button className={stats.followed?"community-quiet":"community-primary"} disabled={busy} onClick={()=>void follow()}>{stats.followed?c("unfollow"):c("follow")}</button>}</div></div><h2 data-no-i18n>{person.account?.display_name||person.username}</h2><p className="community-handle" data-no-i18n>@{person.username}</p>{person.typing&&<span className="community-typing" data-no-i18n>{person.typing}</span>}{person.bio&&<p className="community-body" data-no-i18n>{person.bio}</p>}<div className="community-profile-stats"><button type="button" aria-expanded={peopleMode==="followers"} onClick={()=>setPeopleMode(old=>old==="followers"?null:"followers")}><strong>{stats.followers}</strong> {c("followers")}</button><button type="button" aria-expanded={peopleMode==="following"} onClick={()=>setPeopleMode(old=>old==="following"?null:"following")}><strong>{stats.following}</strong> {c("following")}</button></div>{peopleMode&&<div className="community-profile-people">{people.map(p=><PersonRow key={p.id} person={p}/>)}{!people.length&&<p className="community-muted">{c("noPeople")}</p>}{peopleMore&&<button className="community-quiet" onClick={()=>void morePeople()}>{c("more")}</button>}</div>}</section><Feed author={person.id}/></div>;
}
function Replies({postId,replyCount,onChange}:{postId:string;replyCount:number;onChange:()=>void}){
  const c=useCommunityCopy();const {me,participate,notifyError}=useSocial();const {role}=useLibrary();const [replies,setReplies]=useState<Reply[]>([]);const [body,setBody]=useState("");const [busy,setBusy]=useState(false);const [more,setMore]=useState(false);const [failure,setFailure]=useState(false);
  async function load(append=false){try{const rows=await api.getReplies(postId,append?replies.at(-1):undefined);setReplies(old=>append?[...old,...rows]:rows);setMore(rows.length===30);setFailure(false);}catch{setFailure(true);}}
  useEffect(()=>{void load()},[postId]);
  async function send(e:FormEvent){e.preventDefault();if(!participate()||!me||!body.trim()||busy)return;setBusy(true);try{await api.addReply(postId,me.id,body);setBody("");await load();onChange();}catch(err){notifyError(err);}finally{setBusy(false);}}
  async function remove(id:string){if(!window.confirm(c("deleteReplyConfirm")))return;try{await api.deleteReply(id);setReplies(old=>old.filter(r=>r.id!==id));onChange();}catch(err){notifyError(err);}}
  return <section className="comments community-replies" id="comments"><div className="section-title"><h2><MessageSquare size={20}/>{c("conversation")}</h2><span>{replyCount}</span></div><form className="community-form" onSubmit={send}><textarea rows={3} maxLength={1800} required aria-label={c("replyBody")} placeholder={c("replyBody")} value={body} onChange={e=>setBody(e.target.value)}/><div className="community-form-actions"><button className="community-primary" type="submit" disabled={busy||!body.trim()}>{c("reply")}</button></div></form>{failure&&<Failure message={c("error")} retry={()=>void load()}/>}
    {replies.map(r=><article key={r.id} className="community-reply"><Avatar name={r.author?.account?.display_name} src={r.author?.account?.avatar_url} size={34}/><div><Link to={r.author?profileUrl(r.author):ROOT} className="community-reply-author" data-no-i18n><strong>{r.author?.account?.display_name||r.author?.username}</strong> <span>@{r.author?.username}</span></Link><p className="community-body" data-no-i18n>{r.body}</p></div>{(me?.id===r.author_id||canManage(role))&&<button className="community-action" aria-label={c("remove")} title={c("remove")} onClick={()=>void remove(r.id)}><Trash2 size={16}/></button>}</article>)}{more&&<button className="community-quiet" onClick={()=>void load(true)}>{c("more")}</button>}</section>;
}
function PostPage(){
  const {id}=useParams();const {user}=useLibrary();const c=useCommunityCopy();const [post,setPost]=useState<FeedPost|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState(false);const [rev,setRev]=useState(0);
  useEffect(()=>{let active=true;setLoading(true);setError(false);void api.getFeed("recent",user?.id,undefined,id).then(result=>{if(active)setPost(result.posts[0]||null)}).catch(()=>{if(active)setError(true)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[id,user?.id,rev]);
  if(loading&&!post)return <><Back/><Failure message={c("load")}/></>;if(error)return <><Back/><Failure message={c("error")} retry={()=>setRev(n=>n+1)}/></>;if(!post)return <><Back/><Failure message={c("notFound")}/></>;
  return <div className="community-narrow"><Back/><PostCard post={post} full onChange={()=>setRev(n=>n+1)}/><Replies postId={post.id} replyCount={post.reply_count} onChange={()=>setRev(n=>n+1)}/></div>;
}
function NotificationsPage(){
  const c=useCommunityCopy();const {me,loading,notifyError}=useSocial();const [items,setItems]=useState<Notification[]>([]);const [failed,setFailed]=useState(false);const [pending,setPending]=useState(true);
  async function load(){if(!me)return;setPending(true);try{setItems(await api.getNotifications(me.id));setFailed(false);}catch{setFailed(true);}finally{setPending(false);}}
  useEffect(()=>{void load()},[me?.id]);
  if(loading)return <Failure message={c("load")}/>;if(!me)return <><Back/><Link to={ROOT+"/perfil/editar"} className="community-primary">{c("activate")}</Link></>;
  async function mark(){if(!me)return;try{await api.markNotifications(me.id);await load();}catch(err){notifyError(err);}}
  return <div className="community-narrow"><Header title={c("notifications")} back/><button className="community-quiet" onClick={()=>void mark()}><Check size={17}/>{c("markRead")}</button>{pending&&<Failure message={c("load")}/>} {failed&&<Failure message={c("error")} retry={()=>void load()}/>}
    {!pending&&!failed&&!items.length&&<Failure message={c("noNotifications")}/>}
    <div className="community-notification-list">{items.map(n=><Link className={"community-notification"+(!n.read_at?" unread":"")} key={n.id} to={n.post_id?postUrl(n.post_id):n.actor?profileUrl(n.actor):ROOT}><Avatar name={n.actor?.account?.display_name} src={n.actor?.account?.avatar_url}/><span><strong data-no-i18n>{n.actor?.account?.display_name||n.actor?.username}</strong> {c(n.kind==="follow"?"followedYou":n.kind==="like"?"likedPost":"repliedPost")}</span><ChevronRight size={17}/></Link>)}</div></div>;
}
function Moderation(){
  const {role,loading}=useLibrary();const c=useCommunityCopy();const {notifyError}=useSocial();const [reports,setReports]=useState<Report[]>([]);const [pending,setPending]=useState(true);const [failed,setFailed]=useState(false);
  async function load(){setPending(true);try{setReports(await api.getReports());setFailed(false);}catch{setFailed(true);}finally{setPending(false);}}
  useEffect(()=>{if(canManage(role))void load()},[role]);
  async function resolve(r:Report,remove=false){if(remove&&!window.confirm(c("deleteConfirm")))return;try{if(remove)await api.deletePost(r.post_id);else await api.resolveReport(r.id);await load();}catch(err){notifyError(err);}}
  if(loading)return <Failure message={c("load")}/>;if(!canManage(role))return <><Back/><Failure message={c("permission")}/></>;
  return <div className="community-narrow"><Header title={c("moderation")} back/>{pending&&<Failure message={c("load")}/>} {failed&&<Failure message={c("error")} retry={()=>void load()}/>} {!pending&&!failed&&!reports.length&&<Failure message={c("noReports")}/>}
    {reports.map(r=><article className="community-panel community-mod-report" key={r.id}><Link to={postUrl(r.post_id)}><strong data-no-i18n>{r.post?.title||r.post?.body.slice(0,140)||r.post_id}</strong><ArrowUpRight size={16}/></Link><p className="community-body" data-no-i18n>{r.reason}</p><span className="community-muted" data-no-i18n>@{r.reporter?.username}</span><div className="community-form-actions"><button className="community-quiet" onClick={()=>void resolve(r)}>{c("resolve")}</button><button className="community-danger-link" onClick={()=>void resolve(r,true)}><Trash2 size={16}/>{c("remove")}</button></div></article>)}</div>;
}

export default function Community(){
  const c=useCommunityCopy();const {user,notice}=useLibrary();const navigate=useNavigate();const [state,setState]=useState<{id:string|null;profile:PublicProfile|null;loading:boolean;error:string}>({id:null,profile:null,loading:false,error:""});const [revision,setRevision]=useState(0);
  const id=user?.id||null;
  useEffect(()=>{let active=true;setState({id,profile:null,loading:!!id,error:""});if(id)void api.getProfile(id,true).then(p=>{if(active)setState({id,profile:p,loading:false,error:""})}).catch(err=>{if(active)setState({id,profile:null,loading:false,error:c(api.errorKind(err)==="unavailable"?"unavailable":"error")})});return()=>{active=false}},[id,revision]);
  const me=state.id===id?state.profile:null;
  function notifyError(err:unknown){const key=api.errorKind(err);notice(c(key==="generic"?"error":key));}
  function participate(){if(!user){navigate("/conta");return false;}if(!me){navigate(ROOT+"/perfil/editar");return false;}return true;}
  return <SocialContext.Provider value={{me,loading:state.id!==id||state.loading,error:state.id===id?state.error:"",reload:()=>setRevision(x=>x+1),notifyError,participate}}><div className="community"><Routes><Route index element={<FeedPage/>}/><Route path="perfil/editar" element={<ProfileEditor/>}/><Route path="perfil/:username" element={<ProfilePage/>}/><Route path="post/:id" element={<PostPage/>}/><Route path="notificacoes" element={<NotificationsPage/>}/><Route path="moderacao" element={<Moderation/>}/><Route path="*" element={<><Back/><Failure message={c("notFound")}/></>}/></Routes></div></SocialContext.Provider>;
}
