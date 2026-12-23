import { client, migrationCommunity } from "../client";
import { resolveCommunityAvatars, type AvatarAccount } from "./avatars";

export type Kind = "post" | "article" | "poll";
export type FeedMode = "recent" | "following" | "articles";
export type PublicProfile = {
  id: string; username: string; bio: string; typing: string;
  account: (AvatarAccount & { display_name: string }) | null;
};
export type FeedPost = {
  id: string; author_id: string; kind: Kind; title: string; body: string; poll_options: string[];
  created_at: string; username: string; display_name: string; avatar_url: string | null; typing: string;
  like_count: number; reply_count: number; liked: boolean; vote_counts: number[]; my_vote: number | null;
};
export type Reply = { id: string; post_id: string; author_id: string; body: string; created_at: string; author: PublicProfile | null };
export type Notification = { id: string; kind: "follow" | "like" | "reply"; actor: PublicProfile | null; post_id: string | null; read_at: string | null; created_at: string };
export type Report = { id: string; reason: string; created_at: string; post_id: string; post: { title: string; body: string; kind: Kind } | null; reporter: { username: string } | null };
export type Draft = { kind: Kind; title: string; body: string; options: string[] };
const profileFields = "id,username,bio,typing,account:profiles!community_profiles_id_fkey(display_name,avatar_url,avatar_path)";
const PAGE = 15;
type CommunityTransport = {migrationCommunityRequest?: (path:string,method?:string,body?:unknown)=>Promise<unknown>};
async function migrated<T>(path:string,method="GET",body?:unknown):Promise<T>{
  const transport=(client as unknown as CommunityTransport|null)?.migrationCommunityRequest;
  if(!transport)throw Object.assign(new Error("Comunidade indisponível."),{code:"PGRST202"});
  return await transport("community/"+path,method,body) as T;
}
function query(path:string,values:Record<string,string|undefined>){
  const params=new URLSearchParams();for(const [key,value] of Object.entries(values))if(value!==undefined)params.set(key,value);
  return path+(params.toString()?"?"+params.toString():"");
}
const enc=encodeURIComponent;
function db() { if (!client) throw new Error("Community unavailable"); return client; }
function check<T>(result: { data: T; error: unknown }): T { if (result.error) throw result.error; return result.data; }
async function signPhotos(paths: string[]) {
  return check(await db().storage.from("profile-photos").createSignedUrls(paths, 3600)) ?? [];
}
async function resolveProfiles<T extends PublicProfile | null>(profiles: T[]): Promise<T[]> {
  const accounts = profiles.flatMap(p => p?.account ? [{ ...p.account, id: p.id }] : []);
  const resolved = new Map((await resolveCommunityAvatars(accounts, signPhotos)).map(a => [a.id, a]));
  return profiles.map(p => p?.account
    ? { ...p, account: resolved.get(p.id) ?? p.account }
    : p) as T[];
}
export function errorKind(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "23505") return "duplicate";
  if (code === "P0001") return "throttled";
  if (code === "42501") return "permission";
  if (code === "PGRST202" || code === "PGRST205" || code === "42P01") return "unavailable";
  return "generic";
}
export async function getProfile(value: string, byId = false) {
  if(migrationCommunity)return migrated<PublicProfile|null>(query("profile",byId?{id:value}:{username:value.toLowerCase()}));

  const q = db().from("community_profiles").select(profileFields).eq(byId ? "id" : "username", byId ? value : value.toLowerCase()).maybeSingle();
  const profile = check(await q) as unknown as PublicProfile | null;
  return (await resolveProfiles([profile]))[0];
}
export async function saveProfile(id: string, username: string, bio: string, typing: string, exists: boolean) {
  if(migrationCommunity){await migrated("me/profile","PUT",{username:username.trim().toLowerCase(),bio:bio.trim(),typing:typing.trim()});return;}

  const fields = { username: username.trim().toLowerCase(), bio: bio.trim(), typing: typing.trim() };
  if (exists) check(await db().from("community_profiles").update(fields).eq("id", id).select("id").single());
  else check(await db().from("community_profiles").insert({ id, ...fields }));
}
export async function deleteProfile(id: string) {
  if(migrationCommunity){await migrated("me/profile","DELETE");return;}

  check(await db().from("community_profiles").delete().eq("id", id).select("id").single());
}
export async function discoverProfiles(query = "") {
  if(migrationCommunity)return migrated<PublicProfile[]>("profiles?q="+enc(query.trim().toLowerCase().replace(/[^a-z0-9_]/g,"").slice(0,24)));

  let q = db().from("community_profiles").select(profileFields).order("created_at", { ascending: false }).limit(8);
  if (query.trim()) q = q.ilike("username", "%" + query.trim().toLowerCase().replace(/[^a-z0-9_]/g, "").replace(/_/g, "\\_") + "%");
  return resolveProfiles(check(await q) as unknown as PublicProfile[]);
}
export async function profileStats(id: string, viewer?: string) {
  if(migrationCommunity)return migrated<{followers:number;following:number;followed:boolean}>("profiles/"+enc(id)+"/stats");

  const [followers, following, match] = await Promise.all([
    db().from("community_follows").select("follower_id", { count: "exact", head: true }).eq("following_id", id),
    db().from("community_follows").select("following_id", { count: "exact", head: true }).eq("follower_id", id),
    viewer ? db().from("community_follows").select("following_id").eq("follower_id", viewer).eq("following_id", id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  check(followers); check(following); check(match);
  return { followers: followers.count || 0, following: following.count || 0, followed: !!match.data };
}
export async function followList(id: string, mode: "followers" | "following", before?: string) {
  if(migrationCommunity)return migrated<PublicProfile[]>(query("profiles/"+enc(id)+"/"+mode,{before}));

  const fk = mode === "followers" ? "community_follows_follower_id_fkey" : "community_follows_following_id_fkey";
  const order = mode === "followers" ? "follower_id" : "following_id";
  let q = db().from("community_follows").select(`person:community_profiles!${fk}(${profileFields})`).eq(mode === "followers" ? "following_id" : "follower_id", id).order(order).limit(30);
  if (before) q = q.gt(order, before);
  const rows = check(await q) as unknown as { person: PublicProfile }[];
  return resolveProfiles(rows.map(x => x.person));
}
export async function toggleFollow(viewer: string, other: string, following: boolean) {
  if(migrationCommunity){await migrated("profiles/"+enc(other)+"/follow",following?"DELETE":"PUT");return;}

  if (following) check(await db().from("community_follows").delete().eq("follower_id", viewer).eq("following_id", other));
  else check(await db().from("community_follows").insert({ follower_id: viewer, following_id: other }));
}
export async function getFeed(mode: FeedMode, viewer?: string, author?: string, post?: string, before?: FeedPost) {
  if(migrationCommunity)return migrated<{posts:FeedPost[];more:boolean}>(query("feed",{mode,author,post,before:before?.created_at,beforeId:before?.id}));

  const raw = check(await db().rpc("community_feed_page", {
    p_mode: mode, p_author: author || null, p_post: post || null, p_before: before?.created_at || null,
    p_before_id: before?.id || null, p_limit: PAGE,
  })) as FeedPost[];
  if (viewer) {
    const ids = raw.filter(p => p.kind === "poll").map(p => p.id);
    if (ids.length) {
      const votes = check(await db().from("community_votes").select("post_id,choice").eq("voter_id", viewer).in("post_id", ids));
      const map = new Map((votes ?? []).map(v => [v.post_id, v.choice]));
      raw.forEach(p => { if (p.kind === "poll") p.my_vote = map.get(p.id) ?? null; });
    }
  }
  const authors = [...new Set(raw.map(p => p.author_id))];
  if (authors.length) {
    const accounts = check(await db().from("profiles")
      .select("id,avatar_url,avatar_path").in("id", authors)) as (AvatarAccount & { id: string })[];
    const resolved = new Map((await resolveCommunityAvatars(accounts, signPhotos)).map(a => [a.id, a]));
    raw.forEach(p => {
      const account = resolved.get(p.author_id);
      if (account) p.avatar_url = account.avatar_url;
    });
  }
  return { posts: raw, more: raw.length === PAGE };
}
export async function publishPost(author_id: string, draft: Draft) {
  if(migrationCommunity){await migrated("posts","POST",{kind:draft.kind,title:draft.kind==="post"?"":draft.title.trim(),body:draft.body.trim(),options:draft.kind==="poll"?draft.options.map(x=>x.trim()):[]});return;}

  check(await db().from("community_posts").insert({
    author_id, kind: draft.kind, title: draft.kind === "post" ? "" : draft.title.trim(),
    body: draft.body.trim(), poll_options: draft.kind === "poll" ? draft.options.map(x => x.trim()) : [],
  }));
}
export async function editPost(id: string, title: string, body: string) {
  if(migrationCommunity){await migrated("posts/"+enc(id),"PATCH",{title:title.trim(),body:body.trim()});return;}

  check(await db().from("community_posts").update({ title: title.trim(), body: body.trim() }).eq("id", id).select("id").single());
}
export async function deletePost(id: string) {
  if(migrationCommunity){await migrated("posts/"+enc(id),"DELETE");return;}
 check(await db().from("community_posts").delete().eq("id", id).select("id").single()); }
export async function toggleLike(post_id: string, user_id: string, liked: boolean) {
  if(migrationCommunity){await migrated("posts/"+enc(post_id)+"/like",liked?"DELETE":"PUT");return;}

  if (liked) check(await db().from("community_likes").delete().eq("post_id", post_id).eq("user_id", user_id));
  else check(await db().from("community_likes").insert({ post_id, user_id }));
}
export async function vote(post_id: string, voter_id: string, choice: number) {
  if(migrationCommunity){await migrated("posts/"+enc(post_id)+"/vote","POST",{choice});return;}

  check(await db().from("community_votes").insert({ post_id, voter_id, choice }));
}
export async function getReplies(postId: string, after?: Reply) {
  if(migrationCommunity)return migrated<Reply[]>(query("posts/"+enc(postId)+"/replies",{after:after?.created_at,afterId:after?.id}));

  let q = db().from("community_replies").select(`id,post_id,author_id,body,created_at,author:community_profiles!community_replies_author_id_fkey(${profileFields})`).eq("post_id", postId).order("created_at").order("id").limit(30);
  if (after) q = q.or(`created_at.gt.${after.created_at},and(created_at.eq.${after.created_at},id.gt.${after.id})`);
  const rows = check(await q) as unknown as Reply[];
  const authors = await resolveProfiles(rows.map(r => r.author));
  return rows.map((r, i) => ({ ...r, author: authors[i] }));
}
export async function addReply(post_id: string, author_id: string, body: string) {
  if(migrationCommunity){await migrated("posts/"+enc(post_id)+"/replies","POST",{body:body.trim()});return;}

  check(await db().from("community_replies").insert({ post_id, author_id, body: body.trim() }));
}
export async function deleteReply(id: string) {
  if(migrationCommunity){await migrated("replies/"+enc(id),"DELETE");return;}
 check(await db().from("community_replies").delete().eq("id", id).select("id").single()); }
export async function reportPost(post_id: string, reporter_id: string, reason: string) {
  if(migrationCommunity){await migrated("posts/"+enc(post_id)+"/report","POST",{reason:reason.trim()});return;}

  check(await db().from("community_reports").insert({ post_id, reporter_id, reason: reason.trim() }));
}
export async function getNotifications(id: string) {
  if(migrationCommunity)return migrated<Notification[]>("notifications");

  const rows = check(await db().from("community_notifications").select(`id,kind,post_id,read_at,created_at,actor:community_profiles!community_notifications_actor_id_fkey(${profileFields})`).eq("recipient_id", id).order("created_at", { ascending: false }).limit(30)) as unknown as Notification[];
  const actors = await resolveProfiles(rows.map(n => n.actor));
  return rows.map((n, i) => ({ ...n, actor: actors[i] }));
}
export async function unreadCount(id: string) {
  if(migrationCommunity)return migrated<number>("notifications/unread");

  const result = await db().from("community_notifications").select("id", { head: true, count: "exact" }).eq("recipient_id", id).is("read_at", null);
  check(result); return result.count || 0;
}
export async function markNotifications(id: string) {
  if(migrationCommunity){await migrated("notifications/read","PATCH");return;}

  check(await db().from("community_notifications").update({ read_at: new Date().toISOString() }).eq("recipient_id", id).is("read_at", null));
}
export async function getReports() {
  if(migrationCommunity)return migrated<Report[]>("reports");

  return check(await db().from("community_reports").select("id,post_id,reason,created_at,post:community_posts(title,body,kind),reporter:community_profiles!community_reports_reporter_id_fkey(username)").eq("resolved", false).order("created_at").limit(40)) as unknown as Report[];
}
export async function resolveReport(id: string) {
  if(migrationCommunity){await migrated("reports/"+enc(id),"PATCH");return;}
 check(await db().from("community_reports").update({ resolved: true }).eq("id", id).select("id").single()); }

