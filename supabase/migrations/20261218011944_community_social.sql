-- Community is additive: the existing editorial publications and accounts remain unchanged.
-- Profiles are opt-in, so existing readers are not automatically exposed in the social directory.
create table public.community_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$' and username not in ('admin','owner','moderador','biblioteca','bibliotecadatipologia','support')),
  bio text not null default '' check (char_length(bio) <= 500),
  typing text not null default '' check (char_length(typing) <= 80),
  created_at timestamptz not null default now()
);
create table public.community_follows (
  follower_id uuid not null references public.community_profiles(id) on delete cascade,
  following_id uuid not null references public.community_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(follower_id,following_id), check (follower_id <> following_id)
);
create index community_follows_following on public.community_follows(following_id,follower_id);

create function private.community_valid_options(options text[]) returns boolean
language sql immutable set search_path='' as $$
  select coalesce(cardinality(options) between 2 and 6 and array_ndims(options)=1
    and cardinality(options)=(select count(distinct lower(btrim(o))) from unnest(options) as o)
    and not exists(select 1 from unnest(options) as o where o is null or char_length(btrim(o)) not between 1 and 120),false)
$$;
revoke all on function private.community_valid_options(text[]) from public,anon;
grant execute on function private.community_valid_options(text[]) to authenticated;

create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.community_profiles(id) on delete cascade,
  kind text not null check(kind in ('post','article','poll')),
  title text not null default '' check(char_length(title)<=180),
  body text not null default '',
  poll_options text[] not null default '{}',
  created_at timestamptz not null default now(),
  check (
    (kind='post' and title='' and char_length(btrim(body)) between 1 and 2800 and cardinality(poll_options)=0)
    or (kind='article' and char_length(btrim(title)) between 1 and 180 and char_length(btrim(body)) between 1 and 50000 and cardinality(poll_options)=0)
    or (kind='poll' and char_length(btrim(title)) between 1 and 180 and char_length(body)<=1500 and private.community_valid_options(poll_options))
  )
);
create index community_posts_recent on public.community_posts(created_at desc,id desc);
create index community_posts_author_recent on public.community_posts(author_id,created_at desc,id desc);
create index community_posts_articles on public.community_posts(created_at desc,id desc) where kind='article';

create table public.community_likes (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references public.community_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post_id,user_id)
);
create index community_likes_user on public.community_likes(user_id,post_id);
create table public.community_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author_id uuid not null references public.community_profiles(id) on delete cascade,
  body text not null check(char_length(btrim(body)) between 1 and 1800),
  created_at timestamptz not null default now()
);
create index community_replies_post on public.community_replies(post_id,created_at,id);
create index community_replies_author on public.community_replies(author_id);

-- A voter's choice is visible to that voter alone; public results are aggregate counts.
create table public.community_votes (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  voter_id uuid not null references public.community_profiles(id) on delete cascade,
  choice smallint not null check(choice between 1 and 6),
  created_at timestamptz not null default now(),
  primary key(post_id,voter_id)
);
create index community_votes_voter on public.community_votes(voter_id,post_id);
create index community_votes_choice on public.community_votes(post_id,choice);

create table public.community_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  reporter_id uuid not null references public.community_profiles(id) on delete cascade,
  reason text not null check(char_length(btrim(reason)) between 3 and 500),
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  unique(post_id,reporter_id)
);
create index community_reports_pending on public.community_reports(created_at,id) where not resolved;
create index community_reports_reporter on public.community_reports(reporter_id);
create table public.community_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.community_profiles(id) on delete cascade,
  actor_id uuid not null references public.community_profiles(id) on delete cascade,
  kind text not null check(kind in ('follow','like','reply')),
  subject_id uuid not null,
  post_id uuid references public.community_posts(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique(recipient_id,actor_id,kind,subject_id),
  check(recipient_id<>actor_id)
);
create index community_notifications_recipient on public.community_notifications(recipient_id,created_at desc,id desc);
create index community_notifications_actor on public.community_notifications(actor_id);
create index community_notifications_post on public.community_notifications(post_id);
create index community_notifications_unread on public.community_notifications(recipient_id) where read_at is null;

-- Non-exposed throttle state cannot be reset by deleting a post/reply.
create table private.community_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  last_at timestamptz not null,
  day date not null,
  daily_count integer not null,
  primary key(user_id,action)
);
revoke all on private.community_rate_limits from public,anon,authenticated;
create function private.community_throttle() returns trigger
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); action_name text := tg_argv[0]; wait_seconds integer := tg_argv[1]::integer; daily_max integer := tg_argv[2]::integer; accepted integer;
begin
  if uid is null then raise exception 'Entre na conta para participar.'; end if;
  insert into private.community_rate_limits as lim(user_id,action,last_at,day,daily_count)
  values(uid,action_name,clock_timestamp(),(clock_timestamp() at time zone 'UTC')::date,1)
  on conflict(user_id,action) do update set last_at=excluded.last_at,day=excluded.day,
    daily_count=case when lim.day=excluded.day then lim.daily_count+1 else 1 end
  where lim.last_at <= excluded.last_at - make_interval(secs=>wait_seconds)
    and (lim.day<>excluded.day or lim.daily_count<daily_max)
  returning daily_count into accepted;
  if accepted is null then raise exception 'Aguarde alguns instantes ou tente novamente amanhã.' using errcode='P0001'; end if;
  return new;
end $$;
revoke all on function private.community_throttle() from public,anon,authenticated;
create trigger community_post_limit before insert on public.community_posts for each row execute function private.community_throttle('post','20','40');
create trigger community_reply_limit before insert on public.community_replies for each row execute function private.community_throttle('reply','8','160');
create trigger community_report_limit before insert on public.community_reports for each row execute function private.community_throttle('report','10','30');
create trigger community_follow_limit before insert on public.community_follows for each row execute function private.community_throttle('follow','1','120');
create trigger community_like_limit before insert on public.community_likes for each row execute function private.community_throttle('like','0','400');

create function private.community_notify() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid; actor uuid; target uuid; related_post uuid; event_kind text;
begin
  if tg_table_name='community_follows' then
    recipient:=new.following_id; actor:=new.follower_id; target:=new.following_id; event_kind:='follow';
  elsif tg_table_name='community_likes' then
    select author_id into recipient from public.community_posts where id=new.post_id;
    actor:=new.user_id; target:=new.post_id; related_post:=new.post_id; event_kind:='like';
  elsif tg_table_name='community_replies' then
    select author_id into recipient from public.community_posts where id=new.post_id;
    actor:=new.author_id; target:=new.id; related_post:=new.post_id; event_kind:='reply';
  end if;
  if recipient is not null and actor=auth.uid() and recipient<>actor then
    insert into public.community_notifications(recipient_id,actor_id,kind,subject_id,post_id)
    values(recipient,actor,event_kind,target,related_post) on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function private.community_notify() from public,anon,authenticated;
create trigger community_notify_follow after insert on public.community_follows for each row execute function private.community_notify();
create trigger community_notify_like after insert on public.community_likes for each row execute function private.community_notify();
create trigger community_notify_reply after insert on public.community_replies for each row execute function private.community_notify();

alter table public.community_profiles enable row level security;
alter table public.community_follows enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_likes enable row level security;
alter table public.community_replies enable row level security;
alter table public.community_votes enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_notifications enable row level security;

create policy community_profiles_public on public.community_profiles for select to anon,authenticated using(true);
create policy community_profiles_create on public.community_profiles for insert to authenticated with check(id=(select auth.uid()));
create policy community_profiles_update on public.community_profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy community_profiles_delete on public.community_profiles for delete to authenticated using(id=(select auth.uid()));
create policy community_follows_public on public.community_follows for select to anon,authenticated using(true);
create policy community_follows_create on public.community_follows for insert to authenticated with check(follower_id=(select auth.uid()));
create policy community_follows_delete on public.community_follows for delete to authenticated using(follower_id=(select auth.uid()));
create policy community_posts_public on public.community_posts for select to anon,authenticated using(true);
create policy community_posts_create on public.community_posts for insert to authenticated with check(author_id=(select auth.uid()));
create policy community_posts_edit on public.community_posts for update to authenticated using(author_id=(select auth.uid()) and kind<>'poll') with check(author_id=(select auth.uid()) and kind<>'poll');
create policy community_posts_delete on public.community_posts for delete to authenticated using(author_id=(select auth.uid()) or (select private.is_editor()));
create policy community_likes_public on public.community_likes for select to anon,authenticated using(true);
create policy community_likes_create on public.community_likes for insert to authenticated with check(user_id=(select auth.uid()));
create policy community_likes_delete on public.community_likes for delete to authenticated using(user_id=(select auth.uid()));
create policy community_replies_public on public.community_replies for select to anon,authenticated using(true);
create policy community_replies_create on public.community_replies for insert to authenticated with check(author_id=(select auth.uid()));
create policy community_replies_delete on public.community_replies for delete to authenticated using(author_id=(select auth.uid()) or (select private.is_editor()));
create policy community_votes_own on public.community_votes for select to authenticated using(voter_id=(select auth.uid()));
create policy community_votes_cast on public.community_votes for insert to authenticated with check(
  voter_id=(select auth.uid()) and exists(select 1 from public.community_posts p where p.id=post_id and p.kind='poll' and choice between 1 and cardinality(p.poll_options))
);
create policy community_reports_read on public.community_reports for select to authenticated using(reporter_id=(select auth.uid()) or (select private.is_editor()));
create policy community_reports_create on public.community_reports for insert to authenticated with check(reporter_id=(select auth.uid()));
create policy community_reports_resolve on public.community_reports for update to authenticated using((select private.is_editor())) with check((select private.is_editor()));
create policy community_notifications_own on public.community_notifications for select to authenticated using(recipient_id=(select auth.uid()));
create policy community_notifications_mark on public.community_notifications for update to authenticated using(recipient_id=(select auth.uid())) with check(recipient_id=(select auth.uid()));

revoke all on public.community_profiles,public.community_follows,public.community_posts,public.community_likes,public.community_replies,public.community_votes,public.community_reports,public.community_notifications from public,anon,authenticated;
grant select on public.community_profiles,public.community_follows,public.community_posts,public.community_likes,public.community_replies to anon,authenticated;
grant select on public.community_votes,public.community_reports,public.community_notifications to authenticated;
grant insert(id,username,bio,typing),update(username,bio,typing) on public.community_profiles to authenticated;
grant delete on public.community_profiles to authenticated;
grant insert(follower_id,following_id) on public.community_follows to authenticated;
grant delete on public.community_follows to authenticated;
grant insert(author_id,kind,title,body,poll_options),update(title,body) on public.community_posts to authenticated;
grant delete on public.community_posts to authenticated;
grant insert(post_id,user_id) on public.community_likes to authenticated;
grant delete on public.community_likes to authenticated;
grant insert(post_id,author_id,body) on public.community_replies to authenticated;
grant delete on public.community_replies to authenticated;
grant insert(post_id,voter_id,choice) on public.community_votes to authenticated;
grant insert(post_id,reporter_id,reason),update(resolved) on public.community_reports to authenticated;
grant update(read_at) on public.community_notifications to authenticated;

-- The sole privileged read only returns totals of already public polls, never voter ids.
create function private.community_poll_counts(target uuid) returns bigint[]
language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(coalesce(v.n,0) order by n.option),array[]::bigint[])
  from public.community_posts p
  cross join lateral generate_series(1,cardinality(p.poll_options)) n(option)
  left join lateral (select count(*) n from public.community_votes where post_id=p.id and choice=n.option) v on true
  where p.id=target and p.kind='poll'
$$;
revoke all on function private.community_poll_counts(uuid) from public,anon,authenticated;
grant execute on function private.community_poll_counts(uuid) to anon,authenticated;

-- Stable keyset pagination and bounded feed payloads. This function is invoker
-- security; public visibility, counts and the viewer's own flags respect RLS.
create function public.community_feed_page(
 p_mode text default 'recent', p_author uuid default null, p_post uuid default null,
 p_before timestamptz default null, p_before_id uuid default null, p_limit int default 15
) returns table(id uuid,author_id uuid,kind text,title text,body text,poll_options text[],
 created_at timestamptz,username text,display_name text,avatar_url text,typing text,
 like_count bigint,reply_count bigint,liked boolean,vote_counts bigint[],my_vote smallint)
language sql stable security invoker set search_path='' as $$
  with page as materialized (
    select p.* from public.community_posts p
    where (p_author is null or p.author_id=p_author)
      and (p_post is null or p.id=p_post)
      and (p_before is null or (p.created_at,p.id)<(p_before,coalesce(p_before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
      and (p_mode='recent' or (p_mode='articles' and p.kind='article')
        or (p_mode='following' and exists(select 1 from public.community_follows f where f.follower_id=(select auth.uid()) and f.following_id=p.author_id)))
    order by p.created_at desc,p.id desc
    limit greatest(1,least(coalesce(p_limit,15),30))
  )
  select p.id,p.author_id,p.kind,p.title,
    case when p.kind='article' and p_post is null then left(p.body,600) else p.body end,
    p.poll_options,p.created_at,c.username,b.display_name,b.avatar_url,c.typing,
    (select count(*) from public.community_likes l where l.post_id=p.id),
    (select count(*) from public.community_replies r where r.post_id=p.id),
    exists(select 1 from public.community_likes l where l.post_id=p.id and l.user_id=(select auth.uid())),
    case when p.kind='poll' then private.community_poll_counts(p.id) else array[]::bigint[] end,
    -- anon has no access to vote rows. The separate invoker API for my vote
    -- returns null for guests without requiring any identifying public data.
    null::smallint
  from page p join public.community_profiles c on c.id=p.author_id
  join public.profiles b on b.id=c.id order by p.created_at desc,p.id desc
$$;
revoke all on function public.community_feed_page(text,uuid,uuid,timestamptz,uuid,int) from public;
grant execute on function public.community_feed_page(text,uuid,uuid,timestamptz,uuid,int) to anon,authenticated;
