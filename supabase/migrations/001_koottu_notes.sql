begin;
create schema if not exists koottu;
revoke all on schema koottu from public;
grant usage on schema koottu to authenticated;

create table koottu.books (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 100),
  invite_token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table koottu.members (
  book_id uuid references koottu.books on delete cascade,
  user_id uuid references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  joined_at timestamptz not null default now(),
  primary key(book_id,user_id)
);
create index members_by_user on koottu.members(user_id);
create table koottu.nodes (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references koottu.books on delete cascade,
  parent_id uuid references koottu.nodes on delete cascade,
  kind text not null check(kind in ('subject','chapter','topic')),
  title text not null check(length(trim(title)) between 1 and 120),
  position int not null
);
create index nodes_by_book on koottu.nodes(book_id);
create table koottu.assets (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references koottu.nodes on delete cascade,
  page_number int check(page_number between 1 and 999),
  path text not null unique,
  thumbnail text,
  filename text not null,
  uploader uuid references auth.users,
  created_at timestamptz not null default now(),
  unique(topic_id,page_number)
);
create table koottu.requests (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references koottu.nodes on delete cascade,
  page_number int check(page_number between 1 and 999),
  note text not null default '' check(length(note)<=240),
  requested_by uuid not null references auth.users,
  closed_at timestamptz
);
create unique index one_open_request on koottu.requests(topic_id,coalesce(page_number,0)) where closed_at is null;
create table koottu.batches (
  user_id uuid not null, batch_id uuid not null, topic_id uuid not null references koottu.nodes on delete cascade,
  primary key(user_id,batch_id)
);
create function koottu.member(b uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from koottu.members where book_id=b and user_id=auth.uid());
$$;
revoke all on function koottu.member(uuid) from public;
grant execute on function koottu.member(uuid) to authenticated;

-- Only this revision marker needs to be streamed. Content is fetched in a single consistent snapshot.
create table public.koottu_changes(book_id uuid primary key references koottu.books on delete cascade, revision bigint not null default 1);
alter table public.koottu_changes enable row level security;
revoke all on public.koottu_changes from public, anon, authenticated;
grant select on public.koottu_changes to authenticated;
create policy members_read_changes on public.koottu_changes for select to authenticated using(koottu.member(book_id));
do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.koottu_changes;
  end if;
end $$;

create function koottu.require_member(b uuid) returns void language plpgsql stable set search_path='' as $$
begin
  if not koottu.member(b) then raise exception 'Join this notebook to open it.'; end if;
end $$;
create function koottu.bump(b uuid) returns void language sql set search_path='' as $$
  update public.koottu_changes set revision=revision+1 where book_id=b;
$$;
create function koottu.seed(b uuid) returns void language plpgsql set search_path='' as $$
declare s uuid; c uuid; t uuid; subject_name text; n int;
begin
  insert into koottu.nodes(book_id,kind,title,position) values(b,'subject','Physics',1) returning id into s;
  insert into koottu.nodes(book_id,parent_id,kind,title,position) values(b,s,'chapter','Ray Optics',1) returning id into c;
  insert into koottu.nodes(book_id,parent_id,kind,title,position) values(b,s,'chapter','Wave Optics',2),(b,s,'chapter','Electrostatics',3);
  insert into koottu.nodes(book_id,parent_id,kind,title,position) values(b,c,'topic','Refraction',1) returning id into t;
  for n in 1..4 loop
    insert into koottu.assets(topic_id,page_number,path,thumbnail,filename)
      values(t,n,'sample:'||t||'/refraction-'||n||'.webp','sample:'||t||'/refraction-'||n||'-thumb.webp','Refraction '||n);
  end loop;
  insert into koottu.nodes(book_id,parent_id,kind,title,position) values(b,c,'topic','Lens formula derivation',2) returning id into t;
  foreach n in array array[1,3] loop
    insert into koottu.assets(topic_id,page_number,path,thumbnail,filename)
      values(t,n,'sample:'||t||'/lens-'||n||'.webp','sample:'||t||'/lens-'||n||'-thumb.webp','Lens formula '||n);
  end loop;
  insert into koottu.requests(topic_id,page_number,requested_by) values(t,2,auth.uid());
  insert into koottu.nodes(book_id,parent_id,kind,title,position) values(b,c,'topic','Optical instruments',3) returning id into t;
  insert into koottu.requests(topic_id,note,requested_by) values(t,'For Friday’s class',auth.uid());
  foreach subject_name in array array['Chemistry','Mathematics','Biology'] loop
    insert into koottu.nodes(book_id,kind,title,position) select b,'subject',subject_name,count(*)+1 from koottu.nodes where book_id=b and kind='subject';
  end loop;
end $$;
create function public.kn_create(title text, display_name text, starter boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'Start a session first.'; end if;
  insert into koottu.books(title) values(trim(kn_create.title)) returning id into b;
  insert into koottu.members(book_id,user_id,name) values(b,auth.uid(),trim(display_name));
  insert into public.koottu_changes(book_id) values(b);
  if starter then perform koottu.seed(b); end if;
  return b;
end $$;
create function public.kn_join(token uuid, display_name text) returns uuid language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'Start a session first.'; end if;
  select id into b from koottu.books where invite_token=token;
  if b is null then raise exception 'This invite link is invalid.'; end if;
  insert into koottu.members(book_id,user_id,name) values(b,auth.uid(),trim(display_name))
    on conflict(book_id,user_id) do update set name=excluded.name;
  perform koottu.bump(b);
  return b;
end $$;
create function public.kn_list() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'title',b.title) order by m.joined_at),'[]'::jsonb)
  from koottu.members m join koottu.books b on b.id=m.book_id where m.user_id=auth.uid();
$$;
create function public.kn_state(book uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform koottu.require_member(book);
  select jsonb_build_object('id',b.id,'title',b.title,'invite_token',b.invite_token,'me',auth.uid(),
    'revision',(select revision from public.koottu_changes where book_id=book),
    'members',(select jsonb_agg(jsonb_build_object('id',m.user_id,'name',m.name) order by m.joined_at,m.user_id) from koottu.members m where m.book_id=book),
    'nodes',coalesce((select jsonb_agg(to_jsonb(n) order by n.position,n.id) from koottu.nodes n where n.book_id=book),'[]'::jsonb),
    'assets',coalesce((select jsonb_agg(to_jsonb(a) order by a.page_number,a.created_at) from koottu.assets a join koottu.nodes n on n.id=a.topic_id where n.book_id=book),'[]'::jsonb),
    'requests',coalesce((select jsonb_agg(to_jsonb(r) order by r.page_number,r.id) from koottu.requests r join koottu.nodes n on n.id=r.topic_id where n.book_id=book and r.closed_at is null),'[]'::jsonb))
    into result from koottu.books b where b.id=book;
  return result;
end $$;
create function public.kn_add_node(book uuid, parent uuid, node_kind text, title text) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; parent_kind text;
begin
  perform koottu.require_member(book);
  perform 1 from koottu.books where id=book for update;
  select kind into parent_kind from koottu.nodes where id=parent and book_id=book;
  if not ((node_kind='subject' and parent is null) or (node_kind='chapter' and coalesce(parent_kind,'')='subject')
       or (node_kind='topic' and coalesce(parent_kind,'')='chapter')) then raise exception 'Choose a valid parent.'; end if;
  insert into koottu.nodes(book_id,parent_id,kind,title,position)
    select book,parent,node_kind,trim(kn_add_node.title),coalesce(max(position),0)+1 from koottu.nodes
    where book_id=book and parent_id is not distinct from parent returning id into result;
  perform koottu.bump(book);
  return result;
end $$;
create function koottu.lock_topic(t uuid) returns uuid language plpgsql set search_path='' as $$
declare b uuid;
begin
  select book_id into b from koottu.nodes where id=t and kind='topic';
  perform koottu.require_member(b);
  perform 1 from koottu.nodes where id=t for update;
  return b;
end $$;
create function public.kn_request(topic uuid, page integer, message text default '') returns void language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
  b:=koottu.lock_topic(topic);
  if exists(select from koottu.assets where topic_id=topic and (page is null or page_number=page)) then raise exception 'These notes are already available.'; end if;
  insert into koottu.requests(topic_id,page_number,note,requested_by) values(topic,page,trim(message),auth.uid()) on conflict do nothing;
  perform koottu.bump(b);
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('koottu-notes','koottu-notes',false,26214400,array['image/jpeg','image/png','image/webp','application/pdf']);
create function koottu.file_member(p text) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  return koottu.member(split_part(p,'/',1)::uuid);
exception when invalid_text_representation then return false;
end $$;
revoke all on function koottu.file_member(text) from public;
grant execute on function koottu.file_member(text) to authenticated;
create policy koottu_file_read on storage.objects for select to authenticated
  using(bucket_id='koottu-notes' and koottu.file_member(name));
create policy koottu_file_upload on storage.objects for insert to authenticated
  with check(bucket_id='koottu-notes' and koottu.file_member(name) and split_part(name,'/',2)=auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}(-thumb)?\.(jpg|png|webp|pdf)$');
create function public.kn_commit(topic uuid, batch uuid, files jsonb) returns void language plpgsql security definer set search_path='' as $$
declare b uuid; item jsonb; prefix text; p text; th text; n int; mime text;
begin
  b:=koottu.lock_topic(topic);
  if exists(select from koottu.batches where user_id=auth.uid() and batch_id=batch and topic_id=topic) then return; end if;
  if jsonb_typeof(files) is distinct from 'array' or jsonb_array_length(files) not between 1 and 32 then raise exception 'Choose 1–32 files.'; end if;
  prefix:=b::text||'/'||auth.uid()::text||'/';
  for item in select * from jsonb_array_elements(files) loop
    p:=item->>'path'; th:=item->>'thumbnail'; n:=(item->>'page_number')::int;
    mime:=case when n is null then 'application/pdf' else 'image/jpeg' end;
    if p is null or not starts_with(p,prefix) or not exists(select from storage.objects
      where bucket_id='koottu-notes' and name=p and metadata->>'mimetype'=mime)
      then raise exception 'The file upload is incomplete. Retry to finish.'; end if;
    if n is not null and (th is null or not starts_with(th,prefix) or not exists(select from storage.objects
      where bucket_id='koottu-notes' and name=th and metadata->>'mimetype'='image/jpeg'))
      then raise exception 'The thumbnail upload is incomplete. Retry to finish.'; end if;
    if n is null and th is not null then raise exception 'Invalid PDF thumbnail.'; end if;
    if exists(select from koottu.assets where topic_id=topic and page_number=n)
      then raise exception 'Page % is already in this topic. Choose another page number.',n; end if;
    insert into koottu.assets(topic_id,page_number,path,thumbnail,filename,uploader)
      values(topic,n,p,th,left(coalesce(item->>'filename','Class notes'),200),auth.uid());
    update koottu.requests set closed_at=now() where topic_id=topic and closed_at is null and (page_number is null or page_number=n);
  end loop;
  insert into koottu.batches values(auth.uid(),batch,topic);
  perform koottu.bump(b);
end $$;

-- Helpers and content tables are private. The browser has only the following narrow operations.
revoke all on all tables in schema koottu from public,anon,authenticated;
revoke execute on all functions in schema koottu from public,anon,authenticated;
grant execute on function koottu.member(uuid),koottu.file_member(text) to authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
    where ns.nspname='public' and p.proname in ('kn_create','kn_join','kn_list','kn_state','kn_add_node','kn_request','kn_commit')
  loop
    execute format('revoke all on function %s from public,anon,authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
commit;
