-- チェックインの「1日1回」を、直前24時間ではなく「日本時間の朝8時〜翌朝8時」で数える。
-- App の getCheckInWindowStart（src/utils/checkinEligibility.js）と同じ境目。
-- 毎朝8時の通知に応えたとき、前日の遅い時間にチェックインしていても記録できるようにする。
-- トリガー名・関数名は 20261127165823 のまま（中身だけ差し替える）。
create or replace function public.enforce_check_in_24_hour_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  window_start timestamptz;
begin
  -- Serialize check-ins for the same LINE user so simultaneous requests cannot
  -- both pass the lookback check.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.line_user_id, 0)
  );

  -- 直近の朝8時（日本時間）。8時より前なら前日の朝8時
  window_start := (
    pg_catalog.date_trunc('day', (pg_catalog.clock_timestamp() at time zone 'Asia/Tokyo') - interval '8 hours')
    + interval '8 hours'
  ) at time zone 'Asia/Tokyo';

  if exists (
    select 1
    from public.check_ins as existing
    where existing.line_user_id = new.line_user_id
      and existing.created_at >= window_start
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'You can check in only once per day (from 8:00 JST).';
  end if;

  return new;
end;
$$;
