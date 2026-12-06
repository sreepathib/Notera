begin;

create or replace function koottu.account_signed_in()
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false;
$$;
revoke all on function koottu.account_signed_in() from public,anon,authenticated;
grant execute on function koottu.account_signed_in() to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Student' check (length(trim(display_name)) between 1 and 60),
  school_name text check (school_name is null or length(trim(school_name)) <= 120),
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from public,anon,authenticated;
grant select on public.profiles to authenticated;
create policy profile_read_self on public.profiles for select to authenticated
  using (id=auth.uid() and koottu.account_signed_in());

create or replace function public.notera_profile_for_new_user()
returns trigger language plpgsql security definer set search_path='' as $$
declare candidate text;
begin
  candidate:=coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'),''),
    nullif(trim(new.raw_user_meta_data->>'name'),''),
    nullif(trim(new.raw_user_meta_data->>'full_name'),''),
    nullif(split_part(coalesce(new.email,''),'@',1),''),
    'Student'
  );
  insert into public.profiles(id,display_name)
    values(new.id,left(candidate,60))
    on conflict(id) do nothing;
  return new;
end $$;
revoke all on function public.notera_profile_for_new_user() from public,anon,authenticated;
drop trigger if exists notera_profile_after_signup on auth.users;
create trigger notera_profile_after_signup
  after insert on auth.users for each row execute function public.notera_profile_for_new_user();

insert into public.profiles(id,display_name)
select u.id,left(coalesce(
  nullif(trim(u.raw_user_meta_data->>'display_name'),''),
  nullif(trim(u.raw_user_meta_data->>'name'),''),
  nullif(trim(u.raw_user_meta_data->>'full_name'),''),
  nullif(split_part(coalesce(u.email,''),'@',1),''),
  'Student'
),60)
from auth.users u
on conflict(id) do nothing;

alter table koottu.books add column owner_id uuid references auth.users(id) on delete set null;
update koottu.books b set owner_id=(
  select m.user_id from koottu.members m where m.book_id=b.id order by m.joined_at,m.user_id limit 1
) where owner_id is null;
alter table koottu.members add column role text not null default 'member' check (role in ('owner','member'));
update koottu.members m set role='owner'
from koottu.books b where b.id=m.book_id and b.owner_id=m.user_id;
create index if not exists members_by_book_and_user on koottu.members(book_id,user_id);

create table koottu.invitations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references koottu.books on delete cascade,
  code uuid not null unique default gen_random_uuid(),
  created_by uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '14 days',
  revoked_at timestamptz
);
create index invitations_by_book on koottu.invitations(book_id,created_at desc);
alter table koottu.books enable row level security;
alter table koottu.members enable row level security;
alter table koottu.nodes enable row level security;
alter table koottu.assets enable row level security;
alter table koottu.requests enable row level security;
alter table koottu.batches enable row level security;
alter table koottu.invitations enable row level security;
insert into koottu.invitations(book_id,code,created_by,expires_at)
select b.id,b.invite_token,b.owner_id,now()+interval '30 days'
from koottu.books b where b.owner_id is not null
on conflict(code) do nothing;

create or replace function koottu.member(b uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select koottu.account_signed_in()
    and exists(select 1 from koottu.members where book_id=b and user_id=auth.uid());
$$;
create or replace function koottu.require_member(b uuid)
returns void language plpgsql stable set search_path='' as $$
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to continue.'; end if;
  if not koottu.member(b) then raise exception 'Join this notebook to open it.'; end if;
end $$;

create or replace function public.kn_create(title text, display_name text, starter boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare b uuid; invite uuid;
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to create a study group.'; end if;
  if length(trim(kn_create.title)) not between 1 and 100 then raise exception 'Enter a group name of up to 100 characters.'; end if;
  if length(trim(display_name)) not between 1 and 60 then raise exception 'Enter your display name.'; end if;
  insert into koottu.books(title,owner_id) values(trim(kn_create.title),auth.uid())
    returning id,invite_token into b,invite;
  insert into koottu.members(book_id,user_id,name,role) values(b,auth.uid(),trim(display_name),'owner');
  insert into public.koottu_changes(book_id) values(b);
  insert into koottu.invitations(book_id,code,created_by) values(b,invite,auth.uid());
  insert into public.profiles(id,display_name) values(auth.uid(),trim(display_name))
    on conflict(id) do update set display_name=excluded.display_name,updated_at=now();
  return b;
end $$;

create or replace function public.kn_join(token uuid, display_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to join a study group.'; end if;
  if length(trim(display_name)) not between 1 and 60 then raise exception 'Enter your display name.'; end if;
  select book_id into b from koottu.invitations
    where code=token and revoked_at is null and expires_at>now();
  if b is null then raise exception 'This invitation is invalid, expired or revoked.'; end if;
  insert into koottu.members(book_id,user_id,name) values(b,auth.uid(),trim(display_name))
    on conflict(book_id,user_id) do update set name=excluded.name;
  perform koottu.bump(b);
  return b;
end $$;

create or replace function public.kn_list() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,'title',b.title
  ) order by m.joined_at),'[]'::jsonb)
  from koottu.members m join koottu.books b on b.id=m.book_id
  where m.user_id=auth.uid() and koottu.account_signed_in();
$$;

create or replace function public.kn_state(book uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform koottu.require_member(book);
  select jsonb_build_object(
    'id',b.id,'title',b.title,'owner_id',b.owner_id,'invite_token',
      case when b.owner_id=auth.uid() then
        (select i.code from koottu.invitations i where i.book_id=b.id and i.revoked_at is null and i.expires_at>now()
         order by i.created_at desc limit 1)
      else null end,
    'me',auth.uid(),
    'revision',(select revision from public.koottu_changes where book_id=book),
    'members',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',m.user_id,'name',m.name,'avatar_path',p.avatar_path
    ) order by m.joined_at,m.user_id),'[]'::jsonb)
      from koottu.members m left join public.profiles p on p.id=m.user_id where m.book_id=book),
    'invitations',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'token',i.code,'expires_at',i.expires_at,'revoked_at',i.revoked_at
    ) order by i.created_at desc),'[]'::jsonb)
      from koottu.invitations i where i.book_id=book and b.owner_id=auth.uid()),
    'nodes',coalesce((select jsonb_agg(to_jsonb(n) order by n.position,n.id) from koottu.nodes n where n.book_id=book),'[]'::jsonb),
    'assets',coalesce((select jsonb_agg(to_jsonb(a) order by a.page_number,a.created_at) from koottu.assets a join koottu.nodes n on n.id=a.topic_id where n.book_id=book),'[]'::jsonb),
    'requests',coalesce((select jsonb_agg(to_jsonb(r) order by r.page_number,r.id) from koottu.requests r join koottu.nodes n on n.id=r.topic_id where n.book_id=book and r.closed_at is null),'[]'::jsonb)
  ) into result from koottu.books b where b.id=book;
  return result;
end $$;

create or replace function public.kn_invite_create(book uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare invitation koottu.invitations;
begin
  perform koottu.require_member(book);
  if not exists(select 1 from koottu.books where id=book and owner_id=auth.uid()) then
    raise exception 'Only the group owner can create invitation links.';
  end if;
  insert into koottu.invitations(book_id,created_by) values(book,auth.uid()) returning * into invitation;
  return jsonb_build_object('id',invitation.id,'token',invitation.code,'expires_at',invitation.expires_at);
end $$;

create or replace function public.kn_invite_revoke(book uuid, invitation uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to manage invitations.'; end if;
  if not exists(select 1 from koottu.books where id=book and owner_id=auth.uid()) then
    raise exception 'Only the group owner can revoke invitations.';
  end if;
  update koottu.invitations set revoked_at=now()
    where id=invitation and book_id=book and revoked_at is null;
end $$;

create or replace function public.kn_remove_member(book uuid, member uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to manage members.'; end if;
  if not exists(select 1 from koottu.books where id=book and owner_id=auth.uid()) then
    raise exception 'Only the group owner can manage members.';
  end if;
  if member=auth.uid() then raise exception 'Use group deletion to remove the owner.'; end if;
  delete from koottu.members where book_id=book and user_id=member;
  perform koottu.bump(book);
end $$;

create or replace function public.kn_group_update(book uuid, title text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to change group settings.'; end if;
  if not exists(select 1 from koottu.books where id=book and owner_id=auth.uid()) then
    raise exception 'Only the group owner can change group settings.';
  end if;
  if length(trim(kn_group_update.title)) not between 1 and 100 then raise exception 'Enter a group name of up to 100 characters.'; end if;
  update koottu.books set title=trim(kn_group_update.title) where id=book;
  perform koottu.bump(book);
end $$;

create or replace function public.kn_leave(book uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to leave a group.'; end if;
  if exists(select 1 from koottu.books where id=book and owner_id=auth.uid()) then
    raise exception 'Group owners must delete the group or transfer ownership before leaving.';
  end if;
  delete from koottu.members where book_id=book and user_id=auth.uid();
  perform koottu.bump(book);
end $$;

create or replace function public.kn_group_delete(book uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to delete a group.'; end if;
  if not exists(select 1 from koottu.books where id=book and owner_id=auth.uid()) then
    raise exception 'Only the group owner can delete this group.';
  end if;
  delete from koottu.books where id=book;
end $$;

create or replace function public.kn_profile_update(display_name text, school_name text, avatar_path text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to update your profile.'; end if;
  if length(trim(kn_profile_update.display_name)) not between 1 and 60 then raise exception 'Enter a display name of up to 60 characters.'; end if;
  if school_name is not null and length(trim(school_name))>120 then raise exception 'School names can be up to 120 characters.'; end if;
  if avatar_path is not null and (not starts_with(avatar_path,auth.uid()::text||'/')
     or not exists(select 1 from storage.objects where bucket_id='notera-avatars' and name=avatar_path and metadata->>'mimetype'='image/webp')) then
    raise exception 'Upload your profile picture again before saving.';
  end if;
  insert into public.profiles(id,display_name,school_name,avatar_path)
    values(auth.uid(),trim(kn_profile_update.display_name),nullif(trim(school_name),''),avatar_path)
    on conflict(id) do update set display_name=excluded.display_name,school_name=excluded.school_name,
      avatar_path=excluded.avatar_path,updated_at=now();
  update koottu.members set name=trim(kn_profile_update.display_name) where user_id=auth.uid();
  update public.koottu_changes set revision=revision+1
    where book_id in (select book_id from koottu.members where user_id=auth.uid());
end $$;

create or replace function public.kn_account_delete()
returns void language plpgsql security definer set search_path='' as $$
declare account uuid:=auth.uid(); group_row record; next_owner uuid;
begin
  if not koottu.account_signed_in() then raise exception 'Sign in with a verified account to delete your account.'; end if;
  update public.koottu_changes set revision=revision+1
    where book_id in (select book_id from koottu.members where user_id=account);
  for group_row in select id from koottu.books where owner_id=account loop
    select user_id into next_owner from koottu.members
      where book_id=group_row.id and user_id<>account order by joined_at,user_id limit 1;
    if next_owner is null then
      delete from koottu.books where id=group_row.id;
    else
      update koottu.books set owner_id=next_owner where id=group_row.id;
      update koottu.members set role='member' where book_id=group_row.id;
      update koottu.members set role='owner' where book_id=group_row.id and user_id=next_owner;
    end if;
  end loop;
  delete from auth.users where id=account;
end $$;

create or replace function koottu.avatar_member(p text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare target uuid;
begin
  if not koottu.account_signed_in() then return false; end if;
  target:=split_part(p,'/',1)::uuid;
  if target=auth.uid() then return true; end if;
  return exists(
    select 1 from public.profiles profile
    join koottu.members target_member on target_member.user_id=profile.id
    join koottu.members current_member on current_member.book_id=target_member.book_id
    where profile.id=target and profile.avatar_path=p and current_member.user_id=auth.uid()
  );
exception when invalid_text_representation then return false;
end $$;
revoke all on function koottu.avatar_member(text) from public,anon,authenticated;
grant execute on function koottu.avatar_member(text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('notera-avatars','notera-avatars',false,5242880,array['image/webp'])
on conflict(id) do nothing;
create policy notera_avatar_read on storage.objects for select to authenticated
  using(bucket_id='notera-avatars' and koottu.avatar_member(name));
create policy notera_avatar_upload on storage.objects for insert to authenticated
  with check(bucket_id='notera-avatars' and split_part(name,'/',1)=auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$' and metadata->>'mimetype'='image/webp');
create policy notera_avatar_delete on storage.objects for delete to authenticated
  using(bucket_id='notera-avatars' and split_part(name,'/',1)=auth.uid()::text);

revoke all on all tables in schema koottu from public,anon,authenticated;
revoke all on all functions in schema koottu from public,anon,authenticated;
grant execute on function koottu.account_signed_in(),koottu.member(uuid),koottu.file_member(text),koottu.avatar_member(text) to authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
    where ns.nspname='public' and p.proname in (
      'kn_create','kn_join','kn_list','kn_state','kn_add_node','kn_request','kn_commit',
      'kn_invite_create','kn_invite_revoke','kn_remove_member','kn_group_update','kn_leave',
      'kn_group_delete','kn_profile_update','kn_account_delete'
    )
  loop
    execute format('revoke all on function %s from public,anon,authenticated',f);
    execute format('grant execute on function %s to authenticated',f);
  end loop;
end $$;
commit;
