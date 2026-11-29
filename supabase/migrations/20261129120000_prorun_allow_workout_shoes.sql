-- Allow athletes to persist running shoe attribution on completed workouts
-- and sync shoe wear state in their profile while preserving read-only prescriptions.
create or replace function prorun_private.guard_athlete_write() returns trigger language plpgsql set search_path='' as $$
declare allowed text[]=array['profilePhoto','name','birthDate','age','weight','height','phone','email','readiness','readinessHistory','lastReadiness','raceResults','gamification','shoes','organizationId'];
begin
 if current_user in('postgres','service_role') then return new;end if;
 if tg_op='UPDATE' and new.organization_id is distinct from old.organization_id and not prorun_private.is_admin() then raise exception 'Organization cannot change';end if;
 if not prorun_private.is_coach() and (new.id<>prorun_private.own_athlete() or new.data-allowed is distinct from old.data-allowed) then raise exception 'Only own profile and feedback may be edited';end if;
 return new;
end $$;

create or replace function prorun_private.guard_plan_write() returns trigger language plpgsql set search_path='' as $$
declare before_plan jsonb;after_plan jsonb;w jsonb;s jsonb;wi integer=0;di integer; fields text[]=array['completed','actualDistance','actualDuration','actualPace','actualHeartRate','actualCadence','rpe','notes','gpsRoute','completedAt','feedback','durationMinutes','avgHeartRate','sleepScore','stressScore','sorenessScore','moodScore','menstrualPhase','readinessScore','shoeId','shoeName'];
begin
 if current_user in('postgres','service_role') or prorun_private.is_coach() then return new;end if;
 if new.athlete_id<>prorun_private.own_athlete() then raise exception 'Forbidden';end if;
 before_plan=case when tg_op='INSERT' then '{"weeks":[]}'::jsonb else old.plan_data end;after_plan=new.plan_data;
 before_plan=before_plan-array['freeRuns'];after_plan=after_plan-array['freeRuns'];
 for w in select value from jsonb_array_elements(coalesce(before_plan->'weeks','[]')) loop
  di=0;for s in select value from jsonb_array_elements(w->'workouts') loop
   if s-fields is distinct from (after_plan#>array['weeks',wi::text,'workouts',di::text])-fields then raise exception 'Prescription is read only';end if;
   di=di+1;
  end loop;
  if jsonb_array_length(after_plan#>array['weeks',wi::text,'workouts'])<>di then raise exception 'Prescription is read only';end if;
  before_plan=jsonb_set(before_plan,array['weeks',wi::text],w-array['workouts','actualVolume']);
  after_plan=jsonb_set(after_plan,array['weeks',wi::text],(after_plan#>array['weeks',wi::text])-array['workouts','actualVolume']);wi=wi+1;
 end loop;
 if before_plan is distinct from after_plan then raise exception 'Prescription is read only';end if;
 return new;
end $$;
