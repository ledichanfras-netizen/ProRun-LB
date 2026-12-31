import type { AthletePlan } from '../types';

export class AthleteRescheduleError extends Error {
  readonly needsSetup: boolean;

  constructor(message: string, options?: { needsSetup?: boolean }) {
    super(message);
    this.name = 'AthleteRescheduleError';
    this.needsSetup = Boolean(options?.needsSetup);
  }
}

export const ATHLETE_RESCHEDULE_RPC_SQL = `create or replace function public.prorun_athlete_reschedule_workout(
  p_from_week integer,
  p_from_day integer,
  p_to_week integer,
  p_to_day integer,
  p_target_date text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_actor record;
  v_plan jsonb;
  v_weeks jsonb;
  v_from_week jsonb;
  v_to_week jsonb;
  v_from_workouts jsonb;
  v_to_workouts jsonb;
  v_from_workout jsonb;
  v_to_workout jsonb;
  v_from_irregular boolean;
  v_to_irregular boolean;
  v_target_date date := null;
  v_target_date_str text := null;
  v_has_target_date boolean := false;
  v_target_occupied boolean := false;
  v_week_days text[] := array[
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado',
    'Domingo'
  ];
  v_plan_start date := null;
  v_plan_start_raw text;
  v_from_week_start date := null;
  v_to_week_start date := null;
  v_from_slot_date text := null;
  v_to_slot_date text := null;
  v_from_day_name text;
  v_to_day_name text;
  v_next_from jsonb;
  v_next_to jsonb;
  v_dest_week_idx integer := -1;
  v_idx integer;
  v_w jsonb;
  v_w_start date;
  v_w_first_date text;
  v_moved jsonb;
  v_sorted jsonb;
  v_planned numeric;
  v_actual numeric;
  v_wk jsonb;
  v_dist_raw text;
  v_affected integer[];
  v_a integer;
  v_tmp_date date;
  v_tmp_text text;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Entre novamente.';
  end if;

  if p_from_week is null or p_from_day is null or p_to_week is null or p_to_day is null
     or p_from_week < 0 or p_from_day < 0 or p_to_week < 0 or p_to_day < 0 then
    raise exception 'Posição de treino inválida.';
  end if;

  select * into v_actor
  from public.prorun_accounts
  where user_id = v_uid
    and active = true
    and not must_change_password;

  if v_actor.user_id is null or v_actor.role <> 'athlete' or v_actor.athlete_id is null then
    raise exception 'Apenas o próprio atleta pode usar este reagendamento.';
  end if;

  if to_regprocedure('prorun_private.billing_allowed(uuid)') is not null then
    if not prorun_private.billing_allowed(v_uid) then
      raise exception 'Acesso temporariamente suspenso. Fale com seu treinador.';
    end if;
  end if;

  if p_target_date is not null and btrim(p_target_date) <> '' then
    v_tmp_text := btrim(p_target_date);
    if v_tmp_text !~ '^\\d{4}-\\d{2}-\\d{2}$' then
      raise exception 'Data de destino inválida.';
    end if;
    begin
      v_target_date := to_date(v_tmp_text, 'YYYY-MM-DD');
      if to_char(v_target_date, 'YYYY-MM-DD') <> v_tmp_text then
        raise exception 'Data de destino inválida.';
      end if;
    exception when others then
      raise exception 'Data de destino inválida.';
    end;
    v_target_date_str := v_tmp_text;
    v_has_target_date := true;
  end if;

  select plan_data into v_plan
  from public.athlete_plans
  where athlete_id = v_actor.athlete_id
  for update;

  if v_plan is null or jsonb_typeof(v_plan->'weeks') <> 'array' then
    raise exception 'Plano de treino não encontrado.';
  end if;

  v_weeks := v_plan->'weeks';

  if p_from_week >= jsonb_array_length(v_weeks) then
    raise exception 'Semana de origem inválida.';
  end if;

  v_from_week := v_weeks->p_from_week;
  v_from_workouts := coalesce(v_from_week->'workouts', '[]'::jsonb);

  if p_from_day >= jsonb_array_length(v_from_workouts) then
    raise exception 'Dia de origem inválido.';
  end if;

  v_from_workout := v_from_workouts->p_from_day;
  if v_from_workout is null or jsonb_typeof(v_from_workout) <> 'object' then
    raise exception 'Treino de origem inválido.';
  end if;

  v_plan_start_raw := coalesce(v_plan->>'startDate', v_weeks->0->>'planStartDate');
  if v_plan_start_raw is not null and v_plan_start_raw ~ '^\\d{4}-\\d{2}-\\d{2}$' then
    begin
      v_tmp_date := to_date(v_plan_start_raw, 'YYYY-MM-DD');
      if to_char(v_tmp_date, 'YYYY-MM-DD') = v_plan_start_raw then
        v_plan_start := v_tmp_date;
      end if;
    exception when others then
      v_plan_start := null;
    end;
  end if;

  v_from_irregular := coalesce(v_from_week->>'id', '') like 'import-%'
                      or jsonb_array_length(v_from_workouts) <> 7;

  if p_to_week < jsonb_array_length(v_weeks) then
    v_to_week := v_weeks->p_to_week;
    v_to_workouts := coalesce(v_to_week->'workouts', '[]'::jsonb);
    v_to_irregular := coalesce(v_to_week->>'id', '') like 'import-%'
                      or jsonb_array_length(v_to_workouts) <> 7;
    if p_to_day < jsonb_array_length(v_to_workouts) then
      v_to_workout := v_to_workouts->p_to_day;
    end if;
  else
    v_to_week := null;
    v_to_workouts := '[]'::jsonb;
    v_to_irregular := true;
    v_to_workout := null;
  end if;

  if v_has_target_date then
    select exists (
      select 1
      from jsonb_array_elements(v_weeks) as w(val),
           jsonb_array_elements(coalesce(w.val->'workouts', '[]'::jsonb)) as wk(val)
      where wk.val->>'date' = v_target_date_str
    ) into v_target_occupied;
  end if;

  if v_has_target_date and (
    v_to_workout is null
    or (
      v_from_irregular
      and v_to_irregular
      and not v_target_occupied
      and coalesce(v_to_workout->>'date', '') <> v_target_date_str
    )
  ) then
    v_moved := v_from_workout
      || jsonb_build_object(
        'date', v_target_date_str,
        'day', v_week_days[extract(isodow from v_target_date)::int]
      );

    for v_idx in 0 .. jsonb_array_length(v_weeks) - 1 loop
      v_w := v_weeks->v_idx;
      v_w_start := null;

      v_tmp_text := v_w->>'calendarStartDate';
      if v_tmp_text is not null and v_tmp_text ~ '^\\d{4}-\\d{2}-\\d{2}$' then
        begin
          v_tmp_date := to_date(v_tmp_text, 'YYYY-MM-DD');
          if to_char(v_tmp_date, 'YYYY-MM-DD') = v_tmp_text then
            v_w_start := v_tmp_date - (extract(isodow from v_tmp_date)::int - 1);
          end if;
        exception when others then
          v_w_start := null;
        end;
      end if;

      if v_w_start is null and v_plan_start is not null then
        v_w_start := (v_plan_start - (extract(isodow from v_plan_start)::int - 1)) + (v_idx * 7);
      end if;

      if v_w_start is null then
        select wk.val->>'date' into v_w_first_date
        from jsonb_array_elements(coalesce(v_w->'workouts', '[]'::jsonb)) as wk(val)
        where wk.val->>'date' ~ '^\\d{4}-\\d{2}-\\d{2}$'
        limit 1;
        if v_w_first_date is not null then
          begin
            v_tmp_date := to_date(v_w_first_date, 'YYYY-MM-DD');
            if to_char(v_tmp_date, 'YYYY-MM-DD') = v_w_first_date then
              v_w_start := v_tmp_date - (extract(isodow from v_tmp_date)::int - 1);
            end if;
          exception when others then
            v_w_start := null;
          end;
        end if;
      end if;

      if v_w_start is not null and v_w_start = (v_target_date - (extract(isodow from v_target_date)::int - 1)) then
        v_dest_week_idx := v_idx;
        exit;
      end if;
    end loop;

    if v_dest_week_idx >= 0 and v_dest_week_idx <> p_from_week then
      v_from_workouts := v_from_workouts - p_from_day;
      v_to_workouts := coalesce(v_weeks->v_dest_week_idx->'workouts', '[]'::jsonb) || jsonb_build_array(v_moved);

      select coalesce(jsonb_agg(val order by coalesce(val->>'date', ''), ord), '[]'::jsonb)
      into v_sorted
      from jsonb_array_elements(v_to_workouts) with ordinality as t(val, ord);

      v_weeks := jsonb_set(v_weeks, array[p_from_week::text, 'workouts'], v_from_workouts);
      v_weeks := jsonb_set(v_weeks, array[v_dest_week_idx::text, 'workouts'], v_sorted);
      v_affected := array[p_from_week, v_dest_week_idx];
    else
      v_from_workouts := jsonb_set(v_from_workouts, array[p_from_day::text], v_moved);

      select coalesce(jsonb_agg(val order by coalesce(val->>'date', ''), ord), '[]'::jsonb)
      into v_sorted
      from jsonb_array_elements(v_from_workouts) with ordinality as t(val, ord);

      v_weeks := jsonb_set(v_weeks, array[p_from_week::text, 'workouts'], v_sorted);
      v_affected := array[p_from_week];
    end if;

  else
    if v_to_workout is null or jsonb_typeof(v_to_workout) <> 'object' then
      raise exception 'Posição de destino inválida.';
    end if;

    if v_from_irregular and coalesce(v_from_workout->>'date', '') ~ '^\\d{4}-\\d{2}-\\d{2}$' then
      v_from_slot_date := v_from_workout->>'date';
    elsif not v_from_irregular then
      v_tmp_text := v_from_week->>'calendarStartDate';
      if v_tmp_text is not null and v_tmp_text ~ '^\\d{4}-\\d{2}-\\d{2}$' then
        begin
          v_from_week_start := to_date(v_tmp_text, 'YYYY-MM-DD');
          v_from_slot_date := to_char(v_from_week_start + p_from_day, 'YYYY-MM-DD');
        exception when others then
          v_from_slot_date := null;
        end;
      end if;
      if v_from_slot_date is null and v_plan_start is not null then
        v_from_slot_date := to_char(v_plan_start + (p_from_week * 7 + p_from_day), 'YYYY-MM-DD');
      end if;
      if v_from_slot_date is null and coalesce(v_from_workout->>'date', '') ~ '^\\d{4}-\\d{2}-\\d{2}$' then
        v_from_slot_date := v_from_workout->>'date';
      end if;
    end if;

    if v_to_irregular and coalesce(v_to_workout->>'date', '') ~ '^\\d{4}-\\d{2}-\\d{2}$' then
      v_to_slot_date := v_to_workout->>'date';
    elsif not v_to_irregular then
      v_tmp_text := v_to_week->>'calendarStartDate';
      if v_tmp_text is not null and v_tmp_text ~ '^\\d{4}-\\d{2}-\\d{2}$' then
        begin
          v_to_week_start := to_date(v_tmp_text, 'YYYY-MM-DD');
          v_to_slot_date := to_char(v_to_week_start + p_to_day, 'YYYY-MM-DD');
        exception when others then
          v_to_slot_date := null;
        end;
      end if;
      if v_to_slot_date is null and v_plan_start is not null then
        v_to_slot_date := to_char(v_plan_start + (p_to_week * 7 + p_to_day), 'YYYY-MM-DD');
      end if;
      if v_to_slot_date is null and coalesce(v_to_workout->>'date', '') ~ '^\\d{4}-\\d{2}-\\d{2}$' then
        v_to_slot_date := v_to_workout->>'date';
      end if;
    end if;

    if v_to_slot_date is null and v_has_target_date then
      v_to_slot_date := v_target_date_str;
    end if;

    if not v_from_irregular and p_from_day between 0 and 6 then
      v_from_day_name := v_week_days[p_from_day + 1];
    elsif v_from_slot_date is not null then
      v_from_day_name := v_week_days[extract(isodow from to_date(v_from_slot_date, 'YYYY-MM-DD'))::int];
    else
      v_from_day_name := v_from_workout->>'day';
    end if;

    if not v_to_irregular and p_to_day between 0 and 6 then
      v_to_day_name := v_week_days[p_to_day + 1];
    elsif v_to_slot_date is not null then
      v_to_day_name := v_week_days[extract(isodow from to_date(v_to_slot_date, 'YYYY-MM-DD'))::int];
    else
      v_to_day_name := v_to_workout->>'day';
    end if;

    v_next_from := (v_to_workout - 'date') || jsonb_build_object('day', v_from_day_name);
    if v_from_slot_date is not null then
      v_next_from := v_next_from || jsonb_build_object('date', v_from_slot_date);
    end if;

    v_next_to := (v_from_workout - 'date') || jsonb_build_object('day', v_to_day_name);
    if v_to_slot_date is not null then
      v_next_to := v_next_to || jsonb_build_object('date', v_to_slot_date);
    end if;

    v_weeks := jsonb_set(v_weeks, array[p_from_week::text, 'workouts', p_from_day::text], v_next_from);
    v_weeks := jsonb_set(v_weeks, array[p_to_week::text, 'workouts', p_to_day::text], v_next_to);

    if p_from_week = p_to_week then
      v_affected := array[p_from_week];
    else
      v_affected := array[p_from_week, p_to_week];
    end if;
  end if;

  foreach v_a in array v_affected loop
    v_w := v_weeks->v_a;
    v_from_workouts := coalesce(v_w->'workouts', '[]'::jsonb);

    if coalesce(v_w->>'id', '') like 'import-%' or jsonb_array_length(v_from_workouts) <> 7 then
      select coalesce(jsonb_agg(val order by coalesce(val->>'date', ''), ord), '[]'::jsonb)
      into v_from_workouts
      from jsonb_array_elements(v_from_workouts) with ordinality as t(val, ord);
      v_w := jsonb_set(v_w, array['workouts'], v_from_workouts);
    end if;

    v_planned := 0;
    v_actual := 0;
    for v_wk in select val from jsonb_array_elements(v_from_workouts) as t(val) loop
      v_dist_raw := replace(btrim(coalesce(v_wk->>'distance', '')), ',', '.');
      if v_dist_raw ~ '^-?\\d+(?:\\.\\d+)?$' then
        v_planned := v_planned + v_dist_raw::numeric;
      end if;

      if coalesce((v_wk->>'completed')::boolean, false) then
        v_dist_raw := replace(btrim(coalesce(v_wk->>'actualDistance', '')), ',', '.');
        if v_dist_raw ~ '^-?\\d+(?:\\.\\d+)?$' then
          v_actual := v_actual + v_dist_raw::numeric;
        else
          v_dist_raw := replace(btrim(coalesce(v_wk->>'distance', '')), ',', '.');
          if v_dist_raw ~ '^-?\\d+(?:\\.\\d+)?$' then
            v_actual := v_actual + v_dist_raw::numeric;
          end if;
        end if;
      end if;
    end loop;

    v_w := v_w || jsonb_build_object(
      'totalVolume', round(v_planned, 1),
      'actualVolume', round(v_actual, 1)
    );
    v_weeks := jsonb_set(v_weeks, array[v_a::text], v_w);
  end loop;

  v_plan := jsonb_set(v_plan, array['weeks'], v_weeks);

  update public.athlete_plans
  set plan_data = v_plan
  where athlete_id = v_actor.athlete_id;

  return v_plan;
end;
$$;

revoke all on function public.prorun_athlete_reschedule_workout(integer, integer, integer, integer, text) from public, anon;
grant execute on function public.prorun_athlete_reschedule_workout(integer, integer, integer, integer, text) to authenticated;

notify pgrst, 'reload schema';`;

export function isMissingRescheduleRpcError(err: unknown): boolean {
  const message =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : String(err ?? '');
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    /could not find the function|function .*prorun_athlete_reschedule_workout.* does not exist/i.test(
      message
    )
  );
}

export async function rescheduleWorkoutAsAthlete(params: {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>;
  fromWeekIndex: number;
  fromDayIndex: number;
  toWeekIndex: number;
  toDayIndex: number;
  newDateStr?: string;
}): Promise<AthletePlan> {
  const { data, error } = await params.rpc('prorun_athlete_reschedule_workout', {
    p_from_week: params.fromWeekIndex,
    p_from_day: params.fromDayIndex,
    p_to_week: params.toWeekIndex,
    p_to_day: params.toDayIndex,
    p_target_date: params.newDateStr?.trim() || null,
  });

  if (error) {
    if (isMissingRescheduleRpcError(error)) {
      throw new AthleteRescheduleError(
        'O reagendamento pelo atleta ainda precisa ser ativado no banco de dados. Peça ao seu treinador para concluir essa ativação única.',
        { needsSetup: true }
      );
    }
    throw new AthleteRescheduleError(
      error.message || 'Não foi possível reagendar o treino. Tente novamente.'
    );
  }

  if (!data || typeof data !== 'object' || !Array.isArray((data as AthletePlan).weeks)) {
    throw new AthleteRescheduleError(
      'O servidor não retornou a planilha atualizada. Recarregue a página e confira o treino.'
    );
  }

  return data as AthletePlan;
}
