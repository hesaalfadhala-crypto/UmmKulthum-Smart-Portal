-- A single consolidated roster per indicator in this academic-year plan.
-- Identifiers are normalized and counted during the request. Only totals are retained.
alter table public.green_links add column annual_summary boolean not null default false;
create unique index green_one_annual_summary on public.green_links(indicator_code) where annual_summary;

create function green_private.annual_count(identifiers jsonb) returns integer
language plpgsql immutable set search_path='' as $$
begin
  if jsonb_typeof(identifiers) is distinct from 'array' then
    raise exception 'أدخلي قائمة رموز المشاركات.';
  end if;
  if jsonb_array_length(identifiers)>10000 or exists (
    select 1 from jsonb_array_elements_text(identifiers) item
    where item is null or translate(btrim(item),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') !~ '^[A-Za-z0-9_-]{1,64}$'
  ) then raise exception 'استخدمي رموز حصر داخلية، رمزًا لكل سطر، حتى ١٠٬٠٠٠ رمز.'; end if;
  return (select count(distinct lower(translate(btrim(item),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')))
    from jsonb_array_elements_text(identifiers) item);
end
$$;
revoke all on function green_private.annual_count(jsonb) from public,anon,authenticated;

create or replace function public.green_context() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',p.id,'name',p.full_name,'department',p.department,
    'coordinator',green_private.coordinator(),
    'annual_manager',green_private.coordinator() or
      (p.role in ('principal','assistant_principal') and p.school_access='all'),
    'monitor',green_private.coordinator() or p.role in ('principal','assistant_principal'),
    'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.full_name,'department',s.department) order by s.full_name),'[]')
             from public.profiles s where s.id<>p.id and nullif(s.full_name,'') is not null))
  from public.profiles p where p.id=auth.uid()
$$;

create or replace function public.green_save(record_id uuid, payload jsonb, selections jsonb) returns uuid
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
  annual_manager boolean;
begin
  select * into actor from public.profiles where id=auth.uid();
  if not found then raise exception 'يرجى تسجيل الدخول.'; end if;
  annual_manager := green_private.coordinator() or
    (actor.role in ('principal','assistant_principal') and actor.school_access='all');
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
  elsif activity.owner_id<>actor.id and not green_private.coordinator() and not (
    annual_manager and not exists(
      select 1 from jsonb_array_elements(selections) j
      where not exists (select 1 from public.green_links l where l.activity_id=record_id
        and l.indicator_code=j->>'code' and l.annual_summary)
    )
  ) then
    raise exception 'صلاحية تعديل التوثيق غير متاحة.' using errcode='42501';
  end if;

  if activity.source_id is not null and not (green_private.can_read(record_id) or annual_manager) then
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
    if activity.owner_id<>actor.id and not green_private.coordinator() and
      (selection - 'code' - 'annual_participants' - 'denominator' - 'sdgs') <> '{}'::jsonb
      then raise exception 'صلاحية تعديل التوثيق غير متاحة.' using errcode='42501'; end if;
    if indicator.measurement='annual_percent' then
      if selection ? 'annual_participants' then
        if not annual_manager then raise exception 'إدخال الحصر السنوي الموحّد متاح للمنسقة والإدارة المخوّلة.' using errcode='42501'; end if;
        if activity.kind='activity' or bottom_value is null then
          raise exception 'ارفقي تقرير الحصر السنوي وحددي إجمالي الفئة.'; end if;
        top_value := green_private.annual_count(selection->'annual_participants');
        if top_value > bottom_value then raise exception 'عدد المشاركات الفريدات أكبر من إجمالي الفئة.'; end if;
        perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('green-annual:'||selected_code,0));
        update public.green_links l set numerator=null,denominator=null,annual_summary=false
        from public.green_activities a join public.documentations d on d.id=a.source_id
        where l.activity_id=a.id and l.indicator_code=selected_code and l.annual_summary
        and (d.deleted_at is not null or d.status is distinct from 'published');
        if exists(select 1 from public.green_links where indicator_code=selected_code and annual_summary and activity_id<>record_id) then
          raise exception 'يوجد حصر سنوي لهذا المؤشر. عدّلي الحصر الحالي من لوحة المتابعة.';
        end if;
      elsif top_value is not null or bottom_value is not null then
        raise exception 'أدخلي رموز المشاركات لإزالة التكرار في الحصر السنوي.';
      else
        top_value := prior.numerator;
        bottom_value := prior.denominator;
      end if;
    end if;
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
    insert into public.green_links(activity_id,indicator_code,numerator,denominator,verified,sdgs,covered_ids,updated_by,updated_by_name,annual_summary)
    values(record_id,selected_code,top_value,bottom_value,
      case when indicator.measurement='requirement' then (selection->>'verified')::boolean end,
      case when indicator.sdg_enabled then array(select distinct value::smallint from jsonb_array_elements_text(coalesce(selection->'sdgs','[]'))) else '{}' end,
      covered,actor.id,actor.full_name,indicator.measurement='annual_percent' and top_value is not null)
    on conflict(activity_id,indicator_code) do update set numerator=excluded.numerator,denominator=excluded.denominator,
      verified=excluded.verified,sdgs=excluded.sdgs,covered_ids=excluded.covered_ids,
      annual_summary=excluded.annual_summary,updated_by=excluded.updated_by,updated_by_name=excluded.updated_by_name,updated_at=now();
  end loop;
  return record_id;
end
$$;

