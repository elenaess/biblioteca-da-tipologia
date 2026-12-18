import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("community opt-in, private ballots, pagination, interactions, abuse limits and moderation", async () => {
  const db = new PGlite();
  const a="10000000-0000-4000-8000-000000000001", b="10000000-0000-4000-8000-000000000002", c="10000000-0000-4000-8000-000000000003";
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
      create table auth.identities(user_id uuid,provider text,identity_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
      create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to anon,authenticated; grant select,insert,update,delete on storage.objects to anon,authenticated;`);
    for(const name of fs.readdirSync("supabase/migrations").sort()) await db.exec(fs.readFileSync("supabase/migrations/"+name,"utf8"));
    await db.query("insert into auth.users(id,email) values($1,'a@example.invalid'),($2,'b@example.invalid'),($3,'c@example.invalid')",[a,b,c]);
    await db.query("update private.member_roles set role='admin' where user_id=$1",[c]);
    async function as(id: string|null) {
      await db.exec("reset role"); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||""]);
      await db.exec("set role "+(id?"authenticated":"anon"));
    }
    await as(null);
    assert.equal((await db.query("select * from public.community_profiles")).rows.length,0);
    assert.equal((await db.query("select * from public.community_feed_page()")).rows.length,0);
    await as(a);
    await assert.rejects(db.query("insert into public.community_profiles(id,username) values($1,'fake')",[b]));
    await db.query("insert into public.community_profiles(id,username) values($1,'alpha')",[a]);
    const id=(await db.query<{id:string}>("insert into public.community_posts(author_id,kind,title,poll_options) values($1,'poll','Qual tipo?',array['SP7','SO7']) returning id",[a])).rows[0].id;
    await assert.rejects(db.query("insert into public.community_posts(author_id,kind,body) values($1,'post','spam')",[a]));
    assert.equal((await db.query("update public.community_posts set title='modificado' where id=$1 returning id",[id])).rows.length,0);
    await as(b);
    await db.query("insert into public.community_profiles(id,username) values($1,'beta')",[b]);
    await db.query("insert into public.community_follows(follower_id,following_id) values($1,$2)",[b,a]);
    await db.query("insert into public.community_likes(post_id,user_id) values($1,$2)",[id,b]);
    await assert.rejects(db.query("insert into public.community_votes(post_id,voter_id,choice) values($1,$2,3)",[id,b]));
    await db.query("insert into public.community_votes(post_id,voter_id,choice) values($1,$2,2)",[id,b]);
    await assert.rejects(db.query("insert into public.community_votes(post_id,voter_id,choice) values($1,$2,1)",[id,b]));
    await db.query("insert into public.community_replies(post_id,author_id,body) values($1,$2,'Meu comentário')",[id,b]);
    await db.query("insert into public.community_reports(post_id,reporter_id,reason) values($1,$2,'Teste de denúncia')",[id,b]);
    assert.equal((await db.query("delete from public.community_posts where id=$1 returning id",[id])).rows.length,0);
    assert.equal((await db.query("select * from public.community_feed_page('following')")).rows.length,1);
    assert.equal((await db.query("select * from public.community_notifications")).rows.length,0);
    await as(null);
    await assert.rejects(db.query("select * from public.community_votes"));
    await assert.rejects(db.query("select * from public.community_reports"));
    const feed=(await db.query<any>("select * from public.community_feed_page()")).rows[0];
    assert.equal(String(feed.like_count),"1"); assert.equal(String(feed.reply_count),"1");
    assert.deepEqual(feed.vote_counts.map(String),["0","1"]); assert.equal(feed.liked,false);
    assert.equal(feed.display_name,"Leitor"); assert.ok(!("email" in feed));
    await as(a);
    assert.equal((await db.query("select * from public.community_votes")).rows.length,0);
    assert.equal((await db.query("select * from public.community_reports")).rows.length,0);
    assert.equal((await db.query("select * from public.community_notifications")).rows.length,3);
    await db.query("update public.community_notifications set read_at=now()");
    assert.equal((await db.query("select * from public.community_notifications where read_at is null")).rows.length,0);
    await as(c);
    assert.equal((await db.query("select * from public.community_reports")).rows.length,1);
    await db.query("update public.community_reports set resolved=true where post_id=$1",[id]);
    await db.query("delete from public.community_posts where id=$1",[id]);
    await as(null);
    assert.equal((await db.query("select * from public.community_feed_page()")).rows.length,0);
  } finally { await db.close(); }
});
