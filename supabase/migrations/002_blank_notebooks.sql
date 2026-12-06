begin;

-- Keep the RPC signature compatible with installed clients. Every create now
-- writes only the notebook, its founder's membership and the revision marker.
create or replace function public.kn_create(title text, display_name text, starter boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'Start a session first.'; end if;
  insert into koottu.books(title) values(trim(kn_create.title)) returning id into b;
  insert into koottu.members(book_id,user_id,name) values(b, auth.uid(), trim(display_name));
  insert into public.koottu_changes(book_id) values(b);
  return b;
end $$;

drop function if exists koottu.seed(uuid);
commit;
