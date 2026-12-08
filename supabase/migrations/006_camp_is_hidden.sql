-- 006：營隊「前台隱藏／下架」(is_hidden)
-- 貼到 Supabase → SQL Editor 執行即可，可重複執行（idempotent）。

-- 1) 新增欄位（必要）
alter table camp_camps add column if not exists is_hidden boolean not null default false;

-- 2) 把既有資料同步一次（data 內沒有 is_hidden 的舊營隊＝顯示）
update camp_camps set is_hidden = coalesce((data->>'is_hidden')::boolean, false);

-- 3) 之後後台儲存營隊時，自動把 data 內的 is_hidden 同步到欄位（取代原函式，其餘邏輯不變）
create or replace function camp_admin_save_camp(p_admin_password text, p_camp jsonb, p_teacher_pin text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  cid text;
  pin text;
begin
  perform camp_assert_admin(p_admin_password);
  cid := p_camp->>'id';
  if cid is null or length(cid) = 0 then
    raise exception 'INVALID_CAMP';
  end if;
  if p_teacher_pin is not null and p_teacher_pin !~ '^[0-9]{4}$' then
    raise exception 'INVALID_PIN';
  end if;
  insert into camp_camps (id, data, teacher_pin, is_hidden)
  values (cid, p_camp - 'teacher_pin', coalesce(p_teacher_pin, camp_random_pin()), coalesce((p_camp->>'is_hidden')::boolean, false))
  on conflict (id) do update
    set data = excluded.data,
        teacher_pin = coalesce(p_teacher_pin, camp_camps.teacher_pin, camp_random_pin()),
        is_hidden = excluded.is_hidden;
  select teacher_pin into pin from camp_camps where id = cid;
  return jsonb_build_object('success', true, 'id', cid, 'teacher_pin', pin);
end $$;
grant execute on function camp_admin_save_camp(text, jsonb, text) to anon, authenticated;
