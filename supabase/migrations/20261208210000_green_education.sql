create schema green_private;

create table public.green_indicators (
  code text primary key,
  axis smallint not null check (axis between 1 and 4),
  plan_text text not null,
  short_name text not null,
  measurement text not null check (measurement in ('activity','quantity','percent','annual_percent','requirement')),
  target text,
  responsible text not null,
  plan_locations text[] not null check (cardinality(plan_locations)>0),
  evidence_example text not null,
  value_label text,
  denominator_label text,
  sdg_enabled boolean not null default false,
  audience_enabled boolean not null default false
);

create table green_private.coordinators (
  user_id uuid primary key references public.profiles(id)
);

insert into green_private.coordinators(user_id)
select min(id::text)::uuid from public.profiles
where translate(full_name,'أإآ','ااا')='ايمان خالد فرج'
having count(*)=1;

create table public.green_activities (
  id uuid primary key,
  source_id bigint unique references public.documentations(id),
  owner_id uuid not null references public.profiles(id),
  owner_name text not null,
  department text,
  kind text not null check (kind in ('activity','pdf','previous')),
  title text not null check (length(btrim(title)) between 1 and 300),
  event_date date,
  description text,
  audience text,
  participants uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  check ((kind='previous')=(source_id is not null))
);

create table public.green_links (
  activity_id uuid not null references public.green_activities(id),
  indicator_code text not null references public.green_indicators(code),
  numerator integer check (numerator>=0),
  denominator integer check (denominator>0),
  verified boolean,
  sdgs smallint[] not null default '{}',
  covered_ids uuid[] not null default '{}',
  sync_state text not null default 'pending' check (sync_state in ('pending','failed','synced')),
  updated_by uuid references public.profiles(id),
  updated_by_name text,
  updated_at timestamptz not null default now(),
  primary key (activity_id,indicator_code),
  check (denominator is null or numerator<=denominator),
  check (sdgs <@ array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17]::smallint[])
);

create table green_private.link_history (
  id bigint generated always as identity primary key,
  activity_id uuid not null,
  indicator_code text not null,
  actor_id uuid not null,
  actor_name text not null,
  changed_at timestamptz not null default now(),
  previous_values jsonb
);

-- Retain removal work after a link has been deleted.
create table green_private.archive_removals (
  activity_id uuid not null,
  indicator_code text not null,
  queued_at timestamptz not null default now(),
  primary key (activity_id,indicator_code)
);

create function green_private.coordinator() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from green_private.coordinators where user_id=auth.uid())
$$;

create function green_private.can_read(activity uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists (
    select 1 from public.green_activities a where a.id=activity and (
      a.owner_id=auth.uid() or auth.uid()=any(a.participants) or green_private.coordinator()
      or exists (
        select 1 from public.profiles p where p.id=auth.uid()
        and p.role in ('principal','assistant_principal') and (
          p.school_access='all' or exists (
            select 1 from public.observation_access o where o.user_id=p.id and o.department=a.department and o.can_edit
          )
        )
      )
    ) and (a.source_id is null or exists (
      select 1 from public.documentations d where d.id=a.source_id and d.deleted_at is null and d.status='published'
    ))
  )
$$;

alter table public.green_indicators enable row level security;
alter table public.green_activities enable row level security;
alter table public.green_links enable row level security;
create policy green_indicators_read on public.green_indicators for select to authenticated
  using (exists(select 1 from public.profiles where id=auth.uid()));
create policy green_activities_read on public.green_activities for select to authenticated
  using (green_private.can_read(id) and (source_id is null or exists (
    select 1 from public.documentations d where d.id=source_id and d.deleted_at is null and d.status='published'
  )));
create policy green_links_read on public.green_links for select to authenticated
  using (exists(select 1 from public.green_activities a where a.id=activity_id));

revoke all on schema green_private from public,anon,authenticated;
revoke all on all tables in schema green_private from public,anon,authenticated;
revoke all on all functions in schema green_private from public,anon,authenticated;
grant usage on schema green_private to authenticated;
grant execute on function green_private.can_read(uuid) to authenticated;
revoke all on public.green_indicators,public.green_activities,public.green_links from public,anon,authenticated;
grant select on public.green_indicators,public.green_activities,public.green_links to authenticated;

create function public.green_context() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',p.id,'name',p.full_name,'department',p.department,
    'coordinator',green_private.coordinator(),
    'monitor',green_private.coordinator() or p.role in ('principal','assistant_principal'),
    'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.full_name,'department',s.department) order by s.full_name),'[]')
             from public.profiles s where s.id<>p.id and nullif(s.full_name,'') is not null))
  from public.profiles p where p.id=auth.uid()
$$;

-- Use a private bucket and infer read access from the activity, never from a public link.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('green-education','green-education',false,15728640,array['application/pdf','image/jpeg','image/png','image/webp']);

create policy green_object_read on storage.objects for select to authenticated using (
  case when bucket_id='green-education'
    and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then exists(select 1 from public.green_activities a
    where a.id=((storage.foldername(name))[2])::uuid and a.source_id is null
    and a.owner_id::text=(storage.foldername(name))[1])
    or (storage.foldername(name))[1]=auth.uid()::text
  else false end
);
create policy green_object_insert on storage.objects for insert to authenticated with check (
  bucket_id='green-education' and (storage.foldername(name))[1]=auth.uid()::text
  and cardinality(storage.foldername(name))=2
  and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  and exists(select 1 from public.profiles where id=auth.uid())
  and not exists(select 1 from public.green_activities a where a.id::text=(storage.foldername(name))[2])
);
create policy green_object_delete_unsaved on storage.objects for delete to authenticated using (
  bucket_id='green-education' and (storage.foldername(name))[1]=auth.uid()::text
  and not exists(select 1 from public.green_activities a where a.id::text=(storage.foldername(name))[2])
);

create function public.green_save(record_id uuid, payload jsonb, selections jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor public.profiles%rowtype;
  activity public.green_activities%rowtype;
  source public.documentations%rowtype;
  indicator public.green_indicators%rowtype;
  selection jsonb;
  prior public.green_links%rowtype;
  selected_code text;
  top_value integer;
  bottom_value integer;
  covered uuid[];
  mode text := payload->>'kind';
  origin bigint := (payload->>'source_id')::bigint;
  linking_only boolean := coalesce((payload->>'linking_only')::boolean,false);
  participants uuid[];
begin
  select * into actor from public.profiles where id=auth.uid();
  if not found then raise exception 'يرجى تسجيل الدخول.'; end if;
  if jsonb_typeof(selections) is distinct from 'array' or jsonb_array_length(selections)=0 then
    raise exception 'اختاري مؤشرًا واحدًا على الأقل.';
  end if;
  if origin is not null then
    select * into source from public.documentations
    where id=origin and created_by=actor.id and deleted_at is null and status='published';
    if not found then raise exception 'يمكنك ربط التوثيقات المنشورة التي أنشأتِها من حسابك.'; end if;
    insert into public.green_activities(id,source_id,owner_id,owner_name,department,kind,title,event_date)
    values(record_id,origin,actor.id,actor.full_name,actor.department,'previous',
      left(coalesce(nullif(source.activity,''),'توثيق سابق'),300),source.activity_date::date)
    on conflict(source_id) do nothing;
    select id into record_id from public.green_activities where source_id=origin;
    linking_only := true;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(record_id::text,0));
  select * into activity from public.green_activities where id=record_id for update;
  if not found then
    if mode is null or mode not in ('activity','pdf') then raise exception 'التوثيق غير متاح.'; end if;
    if mode='activity' and (nullif(btrim(payload->>'description'),'') is null or payload->>'event_date' is null) then
      raise exception 'أدخلي الوصف وتاريخ التنفيذ.';
    end if;
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id='green-education' and (storage.foldername(o.name))=array[actor.id::text,record_id::text]
      and (mode='activity' or (o.metadata->>'mimetype'='application/pdf' and (o.metadata->>'size')::bigint<=8388608))
    ) then raise exception 'أرفقي شاهدًا صالحًا قبل الحفظ.'; end if;
    participants := array(select distinct p.id from public.profiles p
      join jsonb_array_elements_text(coalesce(payload->'participants','[]')) item on p.id=item::uuid
      where p.id<>actor.id);
    insert into public.green_activities(id,owner_id,owner_name,department,kind,title,event_date,description,audience,participants)
    values(record_id,actor.id,actor.full_name,actor.department,mode,
      btrim(payload->>'title'),(payload->>'event_date')::date,payload->>'description',payload->>'audience',participants)
    returning * into activity;
  elsif activity.owner_id<>actor.id and not green_private.coordinator() then
    raise exception 'صلاحية تعديل التوثيق غير متاحة.' using errcode='42501';
  end if;

  if activity.source_id is not null and not green_private.can_read(record_id) then
    raise exception 'التوثيق الأصلي غير متاح.';
  end if;
  for selection in select value from jsonb_array_elements(selections) loop
    selected_code := selection->>'code';
    select * into indicator from public.green_indicators where code=selected_code;
    if not found then raise exception 'المؤشر غير متاح.'; end if;
    select * into prior from public.green_links where activity_id=record_id and indicator_code=selected_code;
    if found and linking_only then continue; end if;
    top_value := (selection->>'numerator')::integer;
    bottom_value := (selection->>'denominator')::integer;
    if indicator.measurement='activity' and activity.kind='activity' then top_value:=1; end if;
    if indicator.measurement in ('percent','annual_percent') and (top_value is null)<>(bottom_value is null) then
      raise exception 'أدخلي البسط والمقام معًا، أو اتركيهما لاستكمالهما لاحقًا.';
    end if;
    if indicator.measurement not in ('percent','annual_percent') then bottom_value:=null; end if;
    if indicator.measurement='requirement' then top_value:=null; end if;
    covered := array(select distinct value::uuid from jsonb_array_elements_text(coalesce(selection->'covered_ids','[]')));
    if cardinality(covered)>0 and (indicator.measurement<>'activity' or activity.kind='activity' or exists (
      select 1 from unnest(covered) item where item=record_id or not exists (
        select 1 from public.green_links l join public.green_activities a on a.id=l.activity_id
        where a.id=item and a.kind='activity' and l.indicator_code=selected_code and green_private.can_read(a.id)
      )
    )) then raise exception 'اختاري الأنشطة الموثقة تحت المؤشر نفسه.'; end if;
    delete from green_private.archive_removals where activity_id=record_id and indicator_code=selected_code;
    insert into green_private.link_history(activity_id,indicator_code,actor_id,actor_name,previous_values)
    values(record_id,selected_code,actor.id,actor.full_name,case when prior.activity_id is not null then to_jsonb(prior) end);
    insert into public.green_links(activity_id,indicator_code,numerator,denominator,verified,sdgs,covered_ids,updated_by,updated_by_name)
    values(record_id,selected_code,top_value,bottom_value,
      case when indicator.measurement='requirement' then (selection->>'verified')::boolean end,
      case when indicator.sdg_enabled then array(select distinct value::smallint from jsonb_array_elements_text(coalesce(selection->'sdgs','[]'))) else '{}' end,
      covered,actor.id,actor.full_name)
    on conflict(activity_id,indicator_code) do update set numerator=excluded.numerator,denominator=excluded.denominator,
      verified=excluded.verified,sdgs=excluded.sdgs,covered_ids=excluded.covered_ids,
      updated_by=excluded.updated_by,updated_by_name=excluded.updated_by_name,updated_at=now();
  end loop;
  return record_id;
end
$$;

create function public.green_edit_activity(record_id uuid, payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  actor public.profiles%rowtype;
  original public.green_activities%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid();
  if not found then raise exception 'يرجى تسجيل الدخول.'; end if;
  select * into original from public.green_activities where id=record_id and owner_id=actor.id and kind<>'previous' for update;
  if not found then raise exception 'عدّلي التوثيق السابق من قسمه الأصلي.' using errcode='42501'; end if;
  if original.kind='activity' and (nullif(btrim(payload->>'title'),'') is null
      or nullif(btrim(payload->>'description'),'') is null or payload->>'event_date' is null) then
    raise exception 'أدخلي العنوان والوصف وتاريخ التنفيذ.';
  end if;
  update public.green_activities set
    title=case when kind='activity' then btrim(payload->>'title') else title end,
    description=case when kind='activity' then btrim(payload->>'description') else description end,
    event_date=case when kind='activity' then (payload->>'event_date')::date else event_date end,
    audience=case when kind='activity' then payload->>'audience' else audience end,
    participants=array(select distinct p.id from public.profiles p
      join jsonb_array_elements_text(coalesce(payload->'participants','[]')) item on p.id=item::uuid
      where p.id<>actor.id)
  where id=record_id;
end
$$;

revoke all on function public.green_edit_activity(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.green_edit_activity(uuid,jsonb) to authenticated;

create function public.green_unlink(record_id uuid, code text) returns void
language plpgsql security definer set search_path='' as $$
declare actor public.profiles%rowtype; prior public.green_links%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid();
  if not found then raise exception 'يرجى تسجيل الدخول.'; end if;
  perform 1 from public.green_activities a where a.id=record_id and (a.owner_id=actor.id or green_private.coordinator()) for update;
  if not found then raise exception 'صلاحية تعديل التوثيق غير متاحة.' using errcode='42501'; end if;
  delete from public.green_links where activity_id=record_id and indicator_code=code returning * into prior;
  if found then
    insert into green_private.link_history(activity_id,indicator_code,actor_id,actor_name,previous_values)
    values(record_id,code,actor.id,actor.full_name,to_jsonb(prior));
    insert into green_private.archive_removals(activity_id,indicator_code) values(record_id,code)
    on conflict(activity_id,indicator_code) do update set queued_at=now();
  end if;
end
$$;

revoke all on function public.green_context(),public.green_save(uuid,jsonb,jsonb),public.green_unlink(uuid,text) from public,anon,authenticated;
grant execute on function public.green_context(),public.green_save(uuid,jsonb,jsonb),public.green_unlink(uuid,text) to authenticated;

create function public.green_reclassify(record_id uuid, old_code text, selection jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(record_id::text,0));
  perform 1 from public.green_activities a where a.id=record_id
    and (a.owner_id=auth.uid() or green_private.coordinator()) for update;
  if not found then raise exception 'صلاحية تعديل التوثيق غير متاحة.' using errcode='42501'; end if;
  if old_code=selection->>'code' or not exists(
    select 1 from public.green_links where activity_id=record_id and indicator_code=old_code
  ) then raise exception 'اختاري مؤشرًا آخر لهذا التوثيق.'; end if;
  if exists(select 1 from public.green_links where activity_id=record_id and indicator_code=selection->>'code') then
    raise exception 'مرتبط بهذا المؤشر مسبقًا.';
  end if;
  perform public.green_save(record_id,'{}',jsonb_build_array(selection));
  perform public.green_unlink(record_id,old_code);
end
$$;
revoke all on function public.green_reclassify(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.green_reclassify(uuid,text,jsonb) to authenticated;
