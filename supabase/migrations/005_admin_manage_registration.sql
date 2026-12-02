-- 管理員強制加退選／換場次：繞過報名截止時間與（經確認後）名額上限
-- 可重複執行

-- 名額檢核：管理員 RPC 可用 session 變數暫時放行超額
create or replace function camp_enforce_capacity() returns trigger language plpgsql as $$
begin
  if current_setting('camp.admin_bypass_capacity', true) = 'on' then
    return new;
  end if;
  if new.status = 'enrolled' and (tg_op = 'INSERT' or old.status <> 'enrolled') then
    if (select count(*) from camp_registrations where camp_id = new.camp_id and status = 'enrolled' and id <> new.id)
       >= (select (data->>'max_capacity')::int from camp_camps where id = new.camp_id) then
      raise exception 'CAMP_FULL';
    end if;
  end if;
  return new;
end $$;

drop function if exists camp_admin_manage_registration(text, text, text, text, text, text, text, boolean);

-- p_action: enroll | cancel | transfer
-- enroll: 需 p_camp_id + p_student_name（+ 可選 snapshot）
-- cancel: 需 p_reg_id
-- transfer: 需 p_reg_id + p_to_camp_id（從原營隊取消並轉入新營隊）
create or replace function camp_admin_manage_registration(
  p_admin_password text,
  p_action text,
  p_camp_id text default null,
  p_student_name text default null,
  p_snapshot_student_id text default null,
  p_reg_id text default null,
  p_to_camp_id text default null,
  p_force_over_capacity boolean default false
)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  n text;
  r camp_registrations%rowtype;
  cap int;
  enrolled_n int;
  new_id text;
  snap text;
  target_camp text;
begin
  perform camp_assert_admin(p_admin_password);

  if p_action = 'cancel' then
    select * into r from camp_registrations where id = p_reg_id for update;
    if not found or r.status = 'cancelled' then
      return jsonb_build_object('success', false, 'code', 'DUP', 'message', '找不到報名紀錄（可能已被移除）');
    end if;
    update camp_registrations
      set status = 'cancelled', cancelled_at = now()
      where id = p_reg_id;
    return jsonb_build_object('success', true, 'action', 'cancel', 'reg_id', p_reg_id);

  elsif p_action = 'enroll' then
    n := camp_norm_name(p_student_name);
    if n = '' or p_camp_id is null or p_camp_id = '' then
      return jsonb_build_object('success', false, 'code', 'LOCKED', 'message', '請選擇學生與營隊');
    end if;
    if not exists (select 1 from camp_camps where id = p_camp_id) then
      return jsonb_build_object('success', false, 'code', 'DUP', 'message', '找不到營隊');
    end if;
    if exists (
      select 1 from camp_registrations
      where student_name = n and camp_id = p_camp_id and status in ('enrolled', 'waitlisted')
    ) then
      return jsonb_build_object('success', false, 'code', 'DUP', 'message', '此學生已在本營隊正取或候補名單中');
    end if;

    select (data->>'max_capacity')::int into cap from camp_camps where id = p_camp_id;
    select count(*)::int into enrolled_n from camp_registrations where camp_id = p_camp_id and status = 'enrolled';
    if enrolled_n >= coalesce(cap, 0) and not coalesce(p_force_over_capacity, false) then
      return jsonb_build_object(
        'success', false, 'code', 'FULL_CONFIRM',
        'message', '目前人數已滿，確定要超額加收嗎？'
      );
    end if;

    if coalesce(p_force_over_capacity, false) then
      perform set_config('camp.admin_bypass_capacity', 'on', true);
    end if;

    new_id := gen_random_uuid()::text;
    snap := nullif(trim(coalesce(p_snapshot_student_id, '')), '');
    insert into camp_registrations (id, student_name, snapshot_student_id, camp_id, status, created_at, leave_dates)
    values (new_id, n, snap, p_camp_id, 'enrolled', now(), '{}');

    return jsonb_build_object(
      'success', true, 'action', 'enroll',
      'registration', jsonb_build_object(
        'id', new_id,
        'student_name', n,
        'snapshot_student_id', snap,
        'camp_id', p_camp_id,
        'status', 'enrolled',
        'created_at', now(),
        'leave_dates', '[]'::jsonb
      )
    );

  elsif p_action = 'transfer' then
    select * into r from camp_registrations where id = p_reg_id for update;
    if not found or r.status = 'cancelled' then
      return jsonb_build_object('success', false, 'code', 'DUP', 'message', '找不到原報名紀錄');
    end if;
    target_camp := nullif(trim(coalesce(p_to_camp_id, '')), '');
    if target_camp is null or target_camp = r.camp_id then
      return jsonb_build_object('success', false, 'code', 'LOCKED', 'message', '請選擇要轉入的其他營隊場次');
    end if;
    if not exists (select 1 from camp_camps where id = target_camp) then
      return jsonb_build_object('success', false, 'code', 'DUP', 'message', '找不到目標營隊');
    end if;
    if exists (
      select 1 from camp_registrations
      where student_name = r.student_name and camp_id = target_camp and status in ('enrolled', 'waitlisted')
        and id <> r.id
    ) then
      return jsonb_build_object('success', false, 'code', 'DUP', 'message', '此學生已在目標營隊正取或候補名單中');
    end if;

    select (data->>'max_capacity')::int into cap from camp_camps where id = target_camp;
    select count(*)::int into enrolled_n from camp_registrations where camp_id = target_camp and status = 'enrolled';
    if enrolled_n >= coalesce(cap, 0) and not coalesce(p_force_over_capacity, false) then
      return jsonb_build_object(
        'success', false, 'code', 'FULL_CONFIRM',
        'message', '目標場次目前人數已滿，確定要超額加收嗎？'
      );
    end if;

    -- 先取消原場次，再寫入新場次（同一交易）
    update camp_registrations
      set status = 'cancelled', cancelled_at = now()
      where id = r.id;

    if coalesce(p_force_over_capacity, false) then
      perform set_config('camp.admin_bypass_capacity', 'on', true);
    end if;

    new_id := gen_random_uuid()::text;
    insert into camp_registrations (id, student_name, snapshot_student_id, camp_id, status, created_at, leave_dates)
    values (new_id, r.student_name, r.snapshot_student_id, target_camp, 'enrolled', now(), '{}');

    return jsonb_build_object(
      'success', true, 'action', 'transfer',
      'cancelled_id', r.id,
      'registration', jsonb_build_object(
        'id', new_id,
        'student_name', r.student_name,
        'snapshot_student_id', r.snapshot_student_id,
        'camp_id', target_camp,
        'status', 'enrolled',
        'created_at', now(),
        'leave_dates', '[]'::jsonb
      )
    );

  else
    return jsonb_build_object('success', false, 'code', 'LOCKED', 'message', '未知操作');
  end if;
end $$;

grant execute on function camp_admin_manage_registration(text, text, text, text, text, text, text, boolean) to anon, authenticated;
