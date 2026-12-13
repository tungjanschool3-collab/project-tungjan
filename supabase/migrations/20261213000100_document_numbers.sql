-- Preserve legacy duplicates before FY 2570.
create unique index if not exists txn_school_fy_type_number
on public.transactions (school_id, (extract(year from txn_date + interval '3 months')), (btrim(doc_type, ' .')), doc_no)
where txn_date >= date '2026-10-01' and btrim(doc_type, ' .') in ('บค','บร','บจ','บย');

create or replace function public.assign_txn_number() returns trigger
language plpgsql set search_path = pg_catalog as $$
declare
  kind text := btrim(new.doc_type, ' .');
  first_day date := make_date(extract(year from new.txn_date + interval '3 months')::int - 1,10,1);
  last_no integer;
  taken boolean;
begin
  if kind is null or kind not in ('บค','บร','บจ','บย') then return new; end if;
  if tg_op='UPDATE' and (old.school_id,old.txn_date,old.doc_type,old.doc_no) is not distinct from
    (new.school_id,new.txn_date,new.doc_type,new.doc_no) then return new; end if;
  new.doc_type := kind;
  perform pg_advisory_xact_lock(hashtextextended(new.school_id::text,0));
  select coalesce(max(t.doc_no),0),bool_or(t.doc_no=new.doc_no) into last_no,taken
  from public.transactions t where t.school_id=new.school_id
    and t.txn_date >= first_day and t.txn_date < first_day + interval '1 year'
    and btrim(t.doc_type,' .')=kind and t.id is distinct from new.id;
  if new.doc_no is null then new.doc_no := greatest(last_no,0)+1;
  elsif taken then raise exception 'เลขเอกสารซ้ำในปีงบประมาณนี้' using errcode='23505';
  elsif new.doc_no < 1 then raise exception 'เลขเอกสารต้องเริ่มที่ 1';
  end if;
  return new;
end $$;

create or replace trigger assign_txn_number before insert or update of school_id,txn_date,doc_type,doc_no
on public.transactions for each row execute function public.assign_txn_number();
