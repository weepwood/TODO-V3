-- Pending epoch2 component; do not execute separately.
BEGIN;
-- Do not execute this component as an independent migration.
DO $$ BEGIN
 IF current_setting('todo_v3.upgrade_epoch',true) IS DISTINCT FROM '2'
 OR has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'use the fenced epoch2 upgrade bundle';END IF;
END $$;


CREATE OR REPLACE FUNCTION todo_v3.valid_focus_queue_plan(q jsonb,rounds integer) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE m jsonb; session_id uuid; member_id uuid; ids uuid[]:='{}'; variable boolean;
BEGIN
 IF NOT coalesce(todo_v3.exact(q,ARRAY['sessionId','members']),false) OR jsonb_typeof(q->'members') IS DISTINCT FROM 'array' OR rounds NOT BETWEEN 2 AND 20 OR jsonb_array_length(q->'members')<>rounds THEN RETURN false;END IF;
 session_id:=todo_v3.wire_id(q->'sessionId');
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(q->'members') e WHERE e?'minutes') INTO variable;
 FOR m IN SELECT value FROM jsonb_array_elements(q->'members') LOOP
  IF NOT coalesce(todo_v3.exact(m,ARRAY['taskId','revision']||CASE WHEN variable THEN ARRAY['minutes'] ELSE '{}'::text[] END),false) THEN RETURN false;END IF;
  IF variable THEN PERFORM todo_v3.wire_int(m->'minutes',1,180);END IF;
  member_id:=todo_v3.wire_id(m->'taskId');PERFORM todo_v3.wire_revision(m->'revision');
  IF member_id=session_id OR member_id=ANY(ids) THEN RETURN false;END IF;ids:=array_append(ids,member_id);
 END LOOP;RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
CREATE OR REPLACE FUNCTION todo_v3.focus_queue_task_ready(w uuid,m jsonb) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=(m->>'taskId')::uuid AND t.revision=(m->>'revision')::bigint AND t.status='pending' AND (NOT m?'minutes' OR (m->>'minutes')::int<=t.duration_minutes) AND NOT EXISTS(SELECT 1 FROM todo_v3.task_dependencies dep LEFT JOIN todo_v3.tasks d ON d.workspace_id=dep.workspace_id AND d.id=dep.dependency_id WHERE dep.workspace_id=w AND dep.task_id=t.id AND d.status IS DISTINCT FROM 'completed'))
$$;
CREATE FUNCTION todo_v3.focus_stage_target(c jsonb,q jsonb) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN c->>'phase'='focus' THEN coalesce((q->'members'->((c->>'round')::int-1)->>'minutes')::int,todo_v3.focus_cycle_target(c)) ELSE todo_v3.focus_cycle_target(c) END
$$;
CREATE FUNCTION todo_v3.valid_focus_stage(c jsonb,q jsonb,target integer) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF NOT todo_v3.valid_focus_cycle(c,todo_v3.focus_cycle_target(c)) THEN RETURN false;END IF;
 IF q IS NOT NULL AND (NOT todo_v3.valid_focus_queue_plan(q,(c->>'rounds')::int) OR EXISTS(SELECT 1 FROM jsonb_array_elements(q->'members') e WHERE (e->>'minutes')::int>(c->>'focusMinutes')::int)) THEN RETURN false;END IF;
 RETURN coalesce(target=todo_v3.focus_stage_target(c,q),false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
ALTER TABLE todo_v3.focus_sessions DROP CONSTRAINT focus_cycle_valid;
ALTER TABLE todo_v3.focus_sessions ADD CONSTRAINT focus_cycle_valid CHECK(cycle IS NULL OR todo_v3.valid_focus_stage(cycle,queue_plan,target_minutes));
CREATE OR REPLACE FUNCTION todo_v3.life_apply(w uuid,d uuid,c jsonb,now_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE typ text:=c->>'type'; command_id uuid:=todo_v3.wire_id(c->'id'); br bigint; rev bigint; parent uuid; day_value date;
 name_value text; mode_value text; lifecycle_value jsonb; habit_state text; schedule_value jsonb; schedule_next jsonb; schedule_row jsonb; schedule_day date; schedule_days jsonb; habit_time text; amount_value integer; unit_value text; flag boolean; body jsonb; old jsonb;
 binding_body jsonb; queue_body jsonb; queue_member jsonb; next_task uuid; journal_body jsonb; log_revision bigint; log_amount bigint; log_delta bigint; credit_id uuid; credit_revision bigint; credit_body jsonb; focus_start timestamptz; focus_end timestamptz; pause_total bigint; focus_target integer; cycle_body jsonb; cycle_next jsonb; cycle_round integer; cycle_rounds integer; cycle_end timestamptz; elapsed_ms bigint; opts jsonb; period_value integer; period_body jsonb; freq text; interval_value integer; first_day date; last_day date; title_value text; notes_value text; priority_value integer;
 h todo_v3.habits%ROWTYPE; ck todo_v3.checkins%ROWTYPE; f todo_v3.focus_sessions%ROWTYPE; sr todo_v3.series%ROWTYPE; rw todo_v3.rewards%ROWTYPE; rd todo_v3.redemptions%ROWTYPE; t todo_v3.tasks%ROWTYPE; successor todo_v3.tasks%ROWTYPE; next_id uuid; next_day date; completed_day date;
BEGIN
 IF typ IN('habit.create','habit.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='habit.create' THEN ARRAY['type','id','name','mode','target','unit'] ELSE ARRAY['type','id','baseRevision','name','target','archived'] END) THEN RAISE EXCEPTION 'invalid habit';END IF;
  name_value:=todo_v3.wire_text(c->'name',200,true);amount_value:=todo_v3.wire_int(c->'target',1,1000000000);
  IF typ='habit.create' THEN
   mode_value:=todo_v3.wire_text(c->'mode',8,true);unit_value:=todo_v3.wire_text(c->'unit',32,false);
   IF mode_value NOT IN('binary','quantity') OR mode_value='binary' AND (amount_value<>1 OR unit_value<>'') OR mode_value='quantity' AND unit_value !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid habit mode';END IF;
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids e WHERE e.workspace_id=w AND e.id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'habit');
   INSERT INTO todo_v3.habits(workspace_id,id,name,mode,target,unit) VALUES(w,command_id,name_value,mode_value,amount_value,unit_value) RETURNING * INTO h;
   rev:=h.revision;body:=todo_v3.life_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');IF jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archived';END IF;flag:=(c->>'archived')::boolean;
   SELECT * INTO h FROM todo_v3.habits x WHERE x.workspace_id=w AND x.id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','habit-not-found',NULL,NULL);END IF;
   IF h.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   IF h.mode='binary' AND amount_value<>1 THEN RETURN todo_v3.life_result('rejected','binary-target',NULL,NULL);END IF;
   IF h.target_versions IS NOT NULL AND h.target<>amount_value THEN RETURN todo_v3.life_result('rejected','habit-target-version-required',NULL,NULL);END IF;
   IF h.lifecycle IS NOT NULL AND h.archived<>flag THEN RETURN todo_v3.life_result('rejected','habit-lifecycle-required',NULL,NULL);END IF;
   rev:=h.revision;
   IF (h.name,h.target,h.archived) IS DISTINCT FROM (name_value,amount_value,flag) THEN
    UPDATE todo_v3.habits SET name=name_value,target=amount_value,archived=flag,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
   END IF;
  END IF;
 ELSIF typ='habit.target' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','day','target']) THEN RAISE EXCEPTION 'invalid habit target';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');day_value:=todo_v3.wire_day(c->'day');amount_value:=todo_v3.wire_int(c->'target',1,1000000000);
  SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND OR h.mode<>'quantity' OR todo_v3.habit_status(h.lifecycle,h.archived)<>'active' OR todo_v3.habit_status(h.lifecycle,h.archived,day_value)<>'active' THEN RETURN todo_v3.life_result('rejected','habit-not-active-quantity',NULL,NULL);END IF;
  IF h.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
  schedule_day:=day_value+1;schedule_value:=coalesce(h.target_versions,'[]'::jsonb);
  IF schedule_day>DATE '9998-12-31' OR (schedule_value->-1->>'from')::date>schedule_day THEN RETURN todo_v3.life_result('rejected','habit-target-date-conflict',NULL,NULL);END IF;
  rev:=h.revision;
  IF todo_v3.habit_target_at(h.target_versions,h.target,schedule_day)<>amount_value THEN
   IF (schedule_value->-1->>'from')::date=schedule_day THEN schedule_value:=schedule_value-(-1);END IF;
   schedule_value:=schedule_value||jsonb_build_array(jsonb_build_object('from',to_char(schedule_day,'YYYY-MM-DD'),'target',amount_value));
   IF jsonb_array_length(schedule_value)>366 THEN RETURN todo_v3.life_result('rejected','habit-target-limit',NULL,NULL);END IF;
   UPDATE todo_v3.habits SET target_versions=schedule_value,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
  END IF;
 ELSIF typ='habit.reminder' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','time']) THEN RAISE EXCEPTION 'invalid habit reminder';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');
  habit_time:=CASE WHEN c->'time'='null'::jsonb THEN NULL ELSE todo_v3.wire_text(c->'time',5,true) END;
  IF habit_time IS NOT NULL AND habit_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'invalid habit reminder time';END IF;
  SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','habit-not-found',NULL,NULL);END IF;
  IF h.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
  IF habit_time IS NOT NULL AND todo_v3.habit_status(h.lifecycle,h.archived)<>'active' THEN RETURN todo_v3.life_result('rejected','habit-not-active',NULL,NULL);END IF;
  rev:=h.revision;
  IF h.reminder_time IS DISTINCT FROM habit_time THEN
   UPDATE todo_v3.habits SET reminder_time=habit_time,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
  END IF;
 ELSIF typ IN('habit.rhythm','habit.plan') THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','day','days']||CASE WHEN typ='habit.rhythm' THEN ARRAY['goal'] ELSE ARRAY['enabled'] END) THEN RAISE EXCEPTION 'invalid habit schedule';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');day_value:=todo_v3.wire_day(c->'day');
  schedule_row:=jsonb_build_object('from',c->>'day','days',c->'days')||CASE WHEN typ='habit.rhythm' THEN jsonb_build_object('goal',c->'goal') ELSE jsonb_build_object('enabled',c->'enabled') END;
  IF NOT todo_v3.valid_habit_versions(jsonb_build_array(schedule_row),typ='habit.rhythm') THEN RAISE EXCEPTION 'invalid habit schedule';END IF;
  SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND OR todo_v3.habit_status(h.lifecycle,h.archived)<>'active' OR todo_v3.habit_status(h.lifecycle,h.archived,day_value)<>'active' THEN RETURN todo_v3.life_result('rejected','habit-not-active',NULL,NULL);END IF;
  IF h.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
  schedule_value:=coalesce(CASE WHEN typ='habit.rhythm' THEN h.rhythm ELSE h.planning END,'[]'::jsonb);schedule_day:=day_value;
  IF typ='habit.rhythm' AND jsonb_array_length(schedule_value)>0 THEN
   IF day_value<(schedule_value->0->>'from')::date THEN RETURN todo_v3.life_result('rejected','habit-schedule-date-conflict',NULL,NULL);END IF;
   schedule_day:=day_value+(8-extract(isodow FROM day_value)::int);
  END IF;
  IF schedule_day>DATE '9998-12-31' OR (schedule_value->-1->>'from')::date>schedule_day THEN RETURN todo_v3.life_result('rejected','habit-schedule-date-conflict',NULL,NULL);END IF;
  SELECT jsonb_agg(value ORDER BY (value #>> '{}')::int) INTO schedule_days FROM jsonb_array_elements(c->'days');
  schedule_row:=schedule_row||jsonb_build_object('from',to_char(schedule_day,'YYYY-MM-DD'),'days',schedule_days);
  schedule_next:=schedule_value;
  IF (schedule_value->-1->>'from')::date=schedule_day THEN schedule_next:=schedule_next-(-1);END IF;
  schedule_next:=schedule_next||jsonb_build_array(schedule_row);
  IF jsonb_array_length(schedule_next)>366 THEN RETURN todo_v3.life_result('rejected','habit-schedule-limit',NULL,NULL);END IF;
  rev:=h.revision;
  IF schedule_next IS DISTINCT FROM schedule_value THEN
   UPDATE todo_v3.habits SET rhythm=CASE WHEN typ='habit.rhythm' THEN schedule_next ELSE rhythm END,planning=CASE WHEN typ='habit.plan' THEN schedule_next ELSE planning END,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
  END IF;
 ELSIF typ='habit.lifecycle' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','day','status']) THEN RAISE EXCEPTION 'invalid habit lifecycle';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');day_value:=todo_v3.wire_day(c->'day');habit_state:=todo_v3.wire_text(c->'status',8,true);
  IF habit_state NOT IN('active','paused','archived') THEN RAISE EXCEPTION 'invalid habit status';END IF;
  SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','habit-not-found',NULL,NULL);END IF;
  IF h.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
  IF (h.lifecycle->'changes'->-1->>'from')::date>day_value THEN RETURN todo_v3.life_result('rejected','habit-lifecycle-date-conflict',NULL,NULL);END IF;
  rev:=h.revision;
  IF todo_v3.habit_status(h.lifecycle,h.archived)<>habit_state THEN
   lifecycle_value:=coalesce(h.lifecycle,jsonb_build_object('initial',CASE WHEN h.archived THEN 'archived' ELSE 'active' END,'changes','[]'::jsonb));
   IF lifecycle_value->'changes'->-1->>'from'=c->>'day' THEN lifecycle_value:=jsonb_set(lifecycle_value,'{changes}',(lifecycle_value->'changes')-(-1));END IF;
   lifecycle_value:=jsonb_set(lifecycle_value,'{changes}',(lifecycle_value->'changes')||jsonb_build_array(jsonb_build_object('from',c->>'day','status',habit_state)));
   IF jsonb_array_length(lifecycle_value->'changes')>366 THEN RETURN todo_v3.life_result('rejected','habit-lifecycle-limit',NULL,NULL);END IF;
   UPDATE todo_v3.habits SET lifecycle=lifecycle_value,archived=(habit_state='archived'),revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
  END IF;
 ELSIF typ IN('habit.checkin','habit.correct','habit.increment','habit.logAdjust') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='habit.checkin' THEN ARRAY['type','id','habitId','day','amount']||CASE WHEN c?'habitRevision' THEN ARRAY['habitRevision'] ELSE '{}'::text[] END WHEN typ='habit.increment' THEN ARRAY['type','id','baseRevision','delta'] WHEN typ='habit.logAdjust' THEN ARRAY['type','id','baseRevision','entryRevision','amount'] ELSE ARRAY['type','id','baseRevision','amount'] END) THEN RAISE EXCEPTION 'invalid checkin';END IF;
  amount_value:=CASE WHEN typ='habit.increment' THEN todo_v3.wire_int(c->'delta',1,1000000000) ELSE todo_v3.wire_int(c->'amount',0,1000000000) END;
  IF typ='habit.checkin' THEN
   parent:=todo_v3.wire_id(c->'habitId');day_value:=todo_v3.wire_day(c->'day');
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) OR EXISTS(SELECT 1 FROM todo_v3.checkins WHERE workspace_id=w AND habit_id=parent AND day=day_value) THEN RETURN todo_v3.life_result('conflict','checkin-exists',NULL,NULL);END IF;
   SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=parent;
   IF NOT FOUND OR todo_v3.habit_status(h.lifecycle,h.archived)<>'active' OR todo_v3.habit_status(h.lifecycle,h.archived,day_value)<>'active' THEN RETURN todo_v3.life_result('rejected','habit-not-active',NULL,NULL);END IF;
   IF h.target_versions IS NOT NULL AND NOT c?'habitRevision' THEN RETURN todo_v3.life_result('rejected','habit-revision-required',NULL,NULL);END IF;
   IF c?'habitRevision' AND h.revision<>todo_v3.wire_revision(c->'habitRevision') THEN RETURN todo_v3.life_result('conflict','habit-revision-conflict',NULL,NULL);END IF;
   IF h.mode='binary' AND amount_value>1 THEN RETURN todo_v3.life_result('rejected','binary-amount',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'checkin');
   INSERT INTO todo_v3.checkins(workspace_id,id,habit_id,mode,day,amount,target_at_record,target_revision,journal) VALUES(w,command_id,parent,h.mode,day_value,amount_value,CASE WHEN c?'habitRevision' THEN todo_v3.habit_target_at(h.target_versions,h.target,day_value) ELSE NULL END,CASE WHEN c?'habitRevision' THEN h.revision ELSE NULL END,CASE WHEN h.mode='quantity' THEN todo_v3.habit_journal_append(NULL,0,1,CASE WHEN amount_value>0 THEN 'manual' ELSE 'correction' END,amount_value) ELSE NULL END) RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');SELECT * INTO ck FROM todo_v3.checkins WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','checkin-not-found',NULL,NULL);END IF;
   IF ck.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   IF typ='habit.increment' THEN
    SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=ck.habit_id;
    IF NOT FOUND OR h.mode<>'quantity' OR todo_v3.habit_status(h.lifecycle,h.archived)<>'active' OR todo_v3.habit_status(h.lifecycle,h.archived,ck.day)<>'active' THEN RETURN todo_v3.life_result('rejected','habit-not-active-quantity',NULL,NULL);END IF;
    IF ck.amount>1000000000-amount_value THEN RETURN todo_v3.life_result('rejected','habit-quantity-overflow',NULL,NULL);END IF;
    amount_value:=ck.amount+amount_value;
   END IF;
   IF typ='habit.logAdjust' THEN
    log_revision:=todo_v3.wire_revision(c->'entryRevision');
    IF ck.mode<>'quantity' OR ck.journal IS NULL THEN RETURN todo_v3.life_result('rejected','habit-log-not-editable',NULL,NULL);END IF;
    SELECT (value->>'delta')::bigint INTO log_amount FROM jsonb_array_elements(ck.journal->'entries') WHERE value->>'kind'='manual' AND value->>'revision'=log_revision::text;
    IF log_amount IS NULL THEN RETURN todo_v3.life_result('rejected','habit-log-not-editable',NULL,NULL);END IF;
    log_amount:=log_amount+coalesce((SELECT sum((value->>'delta')::bigint) FROM jsonb_array_elements(ck.journal->'entries') WHERE value->>'kind'='adjust' AND value->>'source'=log_revision::text),0);
    IF log_amount<=0 THEN RETURN todo_v3.life_result('rejected','habit-log-not-editable',NULL,NULL);END IF;
    log_delta:=ck.amount::bigint+amount_value-log_amount;
    IF log_delta<0 THEN RETURN todo_v3.life_result('rejected','habit-quantity-underflow',NULL,NULL);END IF;
    IF log_delta>1000000000 THEN RETURN todo_v3.life_result('rejected','habit-quantity-overflow',NULL,NULL);END IF;
    amount_value:=log_delta::int;
   END IF;
   IF ck.mode='binary' AND amount_value>1 THEN RETURN todo_v3.life_result('rejected','binary-amount',NULL,NULL);END IF;
   rev:=ck.revision;
   IF ck.amount<>amount_value THEN
    IF ck.mode='quantity' AND coalesce(jsonb_array_length(ck.journal->'entries'),0)>=256 THEN RETURN todo_v3.life_result('rejected','habit-journal-limit',NULL,NULL);END IF;
    journal_body:=CASE WHEN ck.mode='quantity' THEN todo_v3.habit_journal_append(ck.journal,ck.amount,ck.revision+1,CASE WHEN typ='habit.increment' THEN 'manual' WHEN typ='habit.logAdjust' THEN 'adjust' ELSE 'correction' END,amount_value-ck.amount,CASE WHEN typ='habit.logAdjust' THEN log_revision::text ELSE NULL END) ELSE NULL END;
    UPDATE todo_v3.checkins SET amount=amount_value,journal=journal_body,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);END IF;
  END IF;
 ELSIF typ='focus.start' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','taskId','startedAt']||CASE WHEN c?'targetMinutes' THEN ARRAY['targetMinutes'] ELSE '{}'::text[] END || CASE WHEN c?'cycle' THEN ARRAY['cycle'] ELSE '{}'::text[] END||CASE WHEN c?'taskRevision' THEN ARRAY['taskRevision'] ELSE '{}'::text[] END||CASE WHEN c?'queuePlan' THEN ARRAY['queuePlan'] ELSE '{}'::text[] END||CASE WHEN c?'habitBinding' THEN ARRAY['habitBinding','habitRevision'] ELSE '{}'::text[] END) THEN RAISE EXCEPTION 'invalid focus start';END IF;
  parent:=CASE WHEN c->'taskId'='null'::jsonb THEN NULL ELSE todo_v3.wire_id(c->'taskId') END;focus_start:=todo_v3.wire_instant(c->'startedAt');focus_target:=CASE WHEN c?'targetMinutes' THEN todo_v3.wire_int(c->'targetMinutes',1,1440) ELSE NULL END;
  IF c?'cycle' THEN IF NOT todo_v3.valid_focus_cycle_config(c->'cycle') OR NOT c?'queuePlan' AND focus_target IS DISTINCT FROM (c->'cycle'->>'focusMinutes')::int THEN RAISE EXCEPTION 'invalid focus cycle';END IF;cycle_body:=c->'cycle'||jsonb_build_object('phase','focus','round',1);END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.focus_sessions WHERE workspace_id=w AND status='running') THEN RETURN todo_v3.life_result('conflict','timer-already-running',NULL,NULL);END IF;
  IF parent IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=parent AND status<>'deleted' AND (cycle_body IS NULL OR status='pending')) THEN RETURN todo_v3.life_result('rejected','task-not-active',NULL,NULL);END IF;
  IF c?'taskRevision' THEN
   IF parent IS NULL OR c?'queuePlan' THEN RAISE EXCEPTION 'invalid focus task fence';END IF;
   PERFORM todo_v3.wire_revision(c->'taskRevision');
   IF NOT todo_v3.focus_queue_task_ready(w,jsonb_build_object('taskId',parent,'revision',c->'taskRevision')) THEN RETURN todo_v3.life_result('conflict','focus-queue-task-conflict',NULL,NULL);END IF;
  END IF;
  IF c?'queuePlan' THEN
   queue_body:=c->'queuePlan';
   IF cycle_body IS NULL OR NOT todo_v3.valid_focus_stage(cycle_body,queue_body,focus_target) OR (queue_body->>'sessionId')::uuid<>command_id OR parent IS DISTINCT FROM (queue_body->'members'->0->>'taskId')::uuid THEN RAISE EXCEPTION 'invalid focus queue plan';END IF;
   FOR queue_member IN SELECT value FROM jsonb_array_elements(queue_body->'members') LOOP
    IF NOT todo_v3.focus_queue_task_ready(w,queue_member) THEN RETURN todo_v3.life_result('conflict','focus-queue-task-conflict',NULL,NULL);END IF;
   END LOOP;
  END IF;
  IF c?'habitBinding' THEN
   binding_body:=c->'habitBinding';
   IF NOT todo_v3.exact(binding_body,ARRAY['habitId','day']) THEN RAISE EXCEPTION 'invalid focus habit binding';END IF;
   credit_id:=todo_v3.wire_id(binding_body->'habitId');day_value:=todo_v3.wire_day(binding_body->'day');
   IF credit_id=command_id OR day_value NOT BETWEEN (focus_start AT TIME ZONE 'UTC')::date-1 AND (focus_start AT TIME ZONE 'UTC')::date+1 THEN RAISE EXCEPTION 'invalid focus habit binding';END IF;
   SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=credit_id;
   IF NOT FOUND OR h.mode<>'quantity' OR h.unit<>'分钟' OR todo_v3.habit_status(h.lifecycle,h.archived)<>'active' OR todo_v3.habit_status(h.lifecycle,h.archived,day_value)<>'active' THEN RETURN todo_v3.life_result('rejected','habit-not-active-minutes',NULL,NULL);END IF;
   IF h.revision<>todo_v3.wire_revision(c->'habitRevision') THEN RETURN todo_v3.life_result('conflict','habit-revision-conflict',NULL,NULL);END IF;
  END IF;
  INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'focus');
  INSERT INTO todo_v3.focus_sessions(workspace_id,id,task_id,owner_device_id,started_at,status,target_minutes,cycle,queue_plan,habit_binding) VALUES(w,command_id,parent,d,focus_start,'running',focus_target,cycle_body,queue_body,binding_body) RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
 ELSIF typ='focus.advance' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','at','nextId']||CASE WHEN c?'credit' THEN ARRAY['credit'] ELSE '{}'::text[] END) THEN RAISE EXCEPTION 'invalid focus advance';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');focus_end:=todo_v3.wire_instant(c->'at');next_id:=CASE WHEN c->'nextId'='null'::jsonb THEN NULL ELSE todo_v3.wire_id(c->'nextId') END;
  IF next_id=command_id THEN RAISE EXCEPTION 'invalid focus next identity';END IF;
  SELECT * INTO f FROM todo_v3.focus_sessions WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND OR f.cycle IS NULL OR f.target_minutes IS NULL THEN RETURN todo_v3.life_result('rejected','focus-cycle-required',NULL,NULL);END IF;
  IF f.revision<>br OR f.status<>'running' THEN RETURN todo_v3.life_result('conflict','timer-conflict',NULL,NULL);END IF;
  IF f.owner_device_id<>d THEN RETURN todo_v3.life_result('conflict','timer-owner-conflict',NULL,NULL);END IF;
  IF f.paused_at IS NOT NULL THEN RETURN todo_v3.life_result('conflict','timer-phase-conflict',NULL,NULL);END IF;
  elapsed_ms:=(extract(epoch FROM focus_end-f.started_at)*1000)::bigint-f.paused_ms;
  cycle_end:=f.started_at+(f.paused_ms+f.target_minutes*60000)*INTERVAL '1 millisecond';
  IF elapsed_ms NOT BETWEEN f.target_minutes*60000 AND f.target_minutes*60000+60000 OR cycle_end<coalesce(f.clock_at,f.started_at) THEN RETURN todo_v3.life_result('rejected','focus-transition-window',NULL,NULL);END IF;
  cycle_round:=(f.cycle->>'round')::int;cycle_rounds:=(f.cycle->>'rounds')::int;cycle_next:=NULL;
  IF cycle_round<cycle_rounds AND (f.task_id IS NULL OR EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=f.task_id AND status='pending')) THEN
   cycle_next:=CASE WHEN f.cycle->>'phase'='focus' THEN f.cycle||jsonb_build_object('phase','break') ELSE f.cycle||jsonb_build_object('phase','focus','round',cycle_round+1) END;
  END IF;
  next_task:=f.task_id;
  IF cycle_next IS NOT NULL AND f.queue_plan IS NOT NULL THEN
   queue_member:=f.queue_plan->'members'->((cycle_next->>'round')::int-1);
   IF NOT todo_v3.focus_queue_task_ready(w,f.queue_plan->'members'->(cycle_round-1)) OR NOT todo_v3.focus_queue_task_ready(w,queue_member) THEN cycle_next:=NULL;
   ELSE next_task:=(queue_member->>'taskId')::uuid;END IF;
  END IF;
  IF (cycle_next IS NULL) IS DISTINCT FROM (next_id IS NULL) THEN RETURN todo_v3.life_result('conflict','focus-cycle-next-conflict',NULL,NULL);END IF;
  IF next_id IS NOT NULL AND EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=next_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
  IF next_id IS NOT NULL AND f.habit_binding IS NOT NULL AND (f.habit_binding->>'day')::date NOT BETWEEN (focus_end AT TIME ZONE 'UTC')::date-1 AND (focus_end AT TIME ZONE 'UTC')::date+1 THEN RETURN todo_v3.life_result('rejected','focus-habit-date-limit',NULL,NULL);END IF;
  IF (f.habit_binding IS NOT NULL AND f.cycle->>'phase'='focus') IS DISTINCT FROM (c?'credit') THEN RETURN todo_v3.life_result('rejected','focus-cycle-credit-required',NULL,NULL);END IF;
  IF c?'credit' THEN
   IF NOT coalesce(todo_v3.exact(c->'credit',ARRAY['habitId','habitRevision','day','checkinId','checkinRevision']),false) THEN RAISE EXCEPTION 'invalid cycle credit';END IF;
   parent:=todo_v3.wire_id(c->'credit'->'habitId');credit_id:=todo_v3.wire_id(c->'credit'->'checkinId');day_value:=todo_v3.wire_day(c->'credit'->'day');
   IF parent=command_id OR credit_id=command_id OR parent=credit_id OR next_id IN(parent,credit_id) THEN RAISE EXCEPTION 'invalid cycle credit identity';END IF;
   IF f.habit_binding->>'habitId'<>parent::text OR f.habit_binding->>'day'<>c->'credit'->>'day' THEN RETURN todo_v3.life_result('rejected','focus-habit-binding-mismatch',NULL,NULL);END IF;
   credit_revision:=CASE WHEN c->'credit'->'checkinRevision'='null'::jsonb THEN NULL ELSE todo_v3.wire_revision(c->'credit'->'checkinRevision') END;
  SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=parent;
  IF NOT FOUND OR h.mode<>'quantity' OR h.unit<>'分钟' OR todo_v3.habit_status(h.lifecycle,h.archived)<>'active' OR todo_v3.habit_status(h.lifecycle,h.archived,day_value)<>'active' THEN RETURN todo_v3.life_result('rejected','habit-not-active-minutes',NULL,NULL);END IF;
  IF h.revision<>todo_v3.wire_revision(c->'credit'->'habitRevision') THEN RETURN todo_v3.life_result('conflict','habit-revision-conflict',NULL,NULL);END IF;
  SELECT * INTO ck FROM todo_v3.checkins WHERE workspace_id=w AND habit_id=parent AND day=day_value;
  IF credit_revision IS NULL THEN
   IF FOUND OR EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=credit_id) THEN RETURN todo_v3.life_result('conflict','habit-checkin-conflict',NULL,NULL);END IF;
  ELSIF NOT FOUND OR ck.id<>credit_id OR ck.revision<>credit_revision THEN RETURN todo_v3.life_result('conflict','habit-checkin-conflict',NULL,NULL);
  END IF;
  amount_value:=f.target_minutes;
  IF credit_revision IS NOT NULL AND ck.amount>1000000000-amount_value THEN RETURN todo_v3.life_result('rejected','habit-quantity-overflow',NULL,NULL);END IF;
  IF credit_revision IS NOT NULL AND coalesce(jsonb_array_length(ck.journal->'entries'),0)>=256 THEN RETURN todo_v3.life_result('rejected','habit-journal-limit',NULL,NULL);END IF;
  credit_body:=jsonb_build_object('habitId',parent,'checkinId',credit_id,'day',c->'credit'->>'day','minutes',amount_value);
  IF credit_revision IS NULL THEN
   INSERT INTO todo_v3.entity_ids VALUES(w,credit_id,'checkin');
   INSERT INTO todo_v3.checkins(workspace_id,id,habit_id,mode,day,amount,target_at_record,target_revision,journal) VALUES(w,credit_id,parent,'quantity',day_value,amount_value,todo_v3.habit_target_at(h.target_versions,h.target,day_value),h.revision,todo_v3.habit_journal_append(NULL,0,1,'focus',amount_value,command_id::text));
  ELSE UPDATE todo_v3.checkins SET amount=amount+amount_value,journal=todo_v3.habit_journal_append(ck.journal,ck.amount,ck.revision+1,'focus',amount_value,command_id::text),revision=revision+1 WHERE workspace_id=w AND id=credit_id;
  END IF;
  END IF;
  UPDATE todo_v3.focus_sessions SET status='finished',ended_at=cycle_end,habit_credit=credit_body,clock_at=CASE WHEN f.clock_at IS NULL THEN NULL ELSE cycle_end END,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;
  body:=todo_v3.life_json(w,command_id);
  IF credit_body IS NOT NULL THEN body:=jsonb_build_array(body,todo_v3.life_json(w,credit_id));END IF;
  IF next_id IS NOT NULL THEN
   INSERT INTO todo_v3.entity_ids VALUES(w,next_id,'focus');
   INSERT INTO todo_v3.focus_sessions(workspace_id,id,task_id,owner_device_id,started_at,status,target_minutes,cycle,queue_plan,habit_binding) VALUES(w,next_id,next_task,d,focus_end,'running',todo_v3.focus_stage_target(cycle_next,f.queue_plan),cycle_next,f.queue_plan,f.habit_binding);
   body:=CASE WHEN jsonb_typeof(body)='array' THEN body||jsonb_build_array(todo_v3.life_json(w,next_id)) ELSE jsonb_build_array(body,todo_v3.life_json(w,next_id)) END;
  END IF;
 ELSIF typ='focus.finishHabit' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','endedAt','habitId','habitRevision','day','checkinId','checkinRevision']) THEN RAISE EXCEPTION 'invalid focus habit finish';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');focus_end:=todo_v3.wire_instant(c->'endedAt');parent:=todo_v3.wire_id(c->'habitId');credit_id:=todo_v3.wire_id(c->'checkinId');day_value:=todo_v3.wire_day(c->'day');
  IF command_id=parent OR command_id=credit_id OR parent=credit_id THEN RAISE EXCEPTION 'invalid focus habit identity';END IF;
  credit_revision:=CASE WHEN c->'checkinRevision'='null'::jsonb THEN NULL ELSE todo_v3.wire_revision(c->'checkinRevision') END;
  SELECT * INTO f FROM todo_v3.focus_sessions WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','focus-not-found',NULL,NULL);END IF;
  IF f.revision<>br OR f.status<>'running' THEN RETURN todo_v3.life_result('conflict','timer-conflict',NULL,NULL);END IF;
  IF f.owner_device_id<>d THEN RETURN todo_v3.life_result('conflict','timer-owner-conflict',NULL,NULL);END IF;
  IF focus_end<coalesce(f.clock_at,f.started_at) THEN RETURN todo_v3.life_result('rejected','invalid-focus-duration',NULL,NULL);END IF;
  pause_total:=f.paused_ms+CASE WHEN f.paused_at IS NULL THEN 0 ELSE (extract(epoch FROM focus_end-f.paused_at)*1000)::bigint END;
  elapsed_ms:=(extract(epoch FROM focus_end-f.started_at)*1000)::bigint-pause_total;
  IF elapsed_ms NOT BETWEEN 60000 AND 86400000 THEN RETURN todo_v3.life_result('rejected','invalid-focus-duration',NULL,NULL);END IF;
  IF f.habit_binding IS NOT NULL AND (f.habit_binding->>'habitId'<>parent::text OR f.habit_binding->>'day'<>c->>'day') THEN RETURN todo_v3.life_result('rejected','focus-habit-binding-mismatch',NULL,NULL);END IF;
  IF f.cycle IS NOT NULL OR day_value NOT BETWEEN (f.started_at AT TIME ZONE 'UTC')::date-1 AND (f.started_at AT TIME ZONE 'UTC')::date+1 THEN RETURN todo_v3.life_result('rejected','invalid-focus-habit-day',NULL,NULL);END IF;
  SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=parent;
  IF NOT FOUND OR h.mode<>'quantity' OR h.unit<>'分钟' OR todo_v3.habit_status(h.lifecycle,h.archived)<>'active' OR todo_v3.habit_status(h.lifecycle,h.archived,day_value)<>'active' THEN RETURN todo_v3.life_result('rejected','habit-not-active-minutes',NULL,NULL);END IF;
  IF h.revision<>todo_v3.wire_revision(c->'habitRevision') THEN RETURN todo_v3.life_result('conflict','habit-revision-conflict',NULL,NULL);END IF;
  SELECT * INTO ck FROM todo_v3.checkins WHERE workspace_id=w AND habit_id=parent AND day=day_value;
  IF credit_revision IS NULL THEN
   IF FOUND OR EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=credit_id) THEN RETURN todo_v3.life_result('conflict','habit-checkin-conflict',NULL,NULL);END IF;
  ELSIF NOT FOUND OR ck.id<>credit_id OR ck.revision<>credit_revision THEN RETURN todo_v3.life_result('conflict','habit-checkin-conflict',NULL,NULL);
  END IF;
  amount_value:=(elapsed_ms/60000)::int;
  IF credit_revision IS NOT NULL AND ck.amount>1000000000-amount_value THEN RETURN todo_v3.life_result('rejected','habit-quantity-overflow',NULL,NULL);END IF;
  IF credit_revision IS NOT NULL AND coalesce(jsonb_array_length(ck.journal->'entries'),0)>=256 THEN RETURN todo_v3.life_result('rejected','habit-journal-limit',NULL,NULL);END IF;
  credit_body:=jsonb_build_object('habitId',parent,'checkinId',credit_id,'day',c->>'day','minutes',amount_value);
  IF credit_revision IS NULL THEN
   INSERT INTO todo_v3.entity_ids VALUES(w,credit_id,'checkin');
   INSERT INTO todo_v3.checkins(workspace_id,id,habit_id,mode,day,amount,target_at_record,target_revision,journal) VALUES(w,credit_id,parent,'quantity',day_value,amount_value,todo_v3.habit_target_at(h.target_versions,h.target,day_value),h.revision,todo_v3.habit_journal_append(NULL,0,1,'focus',amount_value,command_id::text));
  ELSE UPDATE todo_v3.checkins SET amount=amount+amount_value,journal=todo_v3.habit_journal_append(ck.journal,ck.amount,ck.revision+1,'focus',amount_value,command_id::text),revision=revision+1 WHERE workspace_id=w AND id=credit_id;
  END IF;
  UPDATE todo_v3.focus_sessions SET ended_at=focus_end,status='finished',paused_at=NULL,paused_ms=pause_total,clock_at=CASE WHEN f.clock_at IS NULL THEN NULL ELSE focus_end END,habit_credit=credit_body,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;
  body:=jsonb_build_array(todo_v3.life_json(w,command_id),todo_v3.life_json(w,credit_id));
 ELSIF typ IN('focus.pause','focus.resume','focus.finish','focus.cancel','focus.takeover') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='focus.takeover' THEN ARRAY['type','id','baseRevision'] WHEN typ IN('focus.pause','focus.resume') THEN ARRAY['type','id','baseRevision','at'] ELSE ARRAY['type','id','baseRevision','endedAt'] END) THEN RAISE EXCEPTION 'invalid focus command';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');SELECT * INTO f FROM todo_v3.focus_sessions WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','focus-not-found',NULL,NULL);END IF;
  IF f.revision<>br OR f.status<>'running' THEN RETURN todo_v3.life_result('conflict','timer-conflict',NULL,NULL);END IF;
  rev:=f.revision;
  IF typ='focus.takeover' THEN
   IF f.owner_device_id<>d THEN UPDATE todo_v3.focus_sessions SET owner_device_id=d,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);END IF;
  ELSE
   focus_end:=todo_v3.wire_instant(CASE WHEN typ IN('focus.pause','focus.resume') THEN c->'at' ELSE c->'endedAt' END);
   IF f.owner_device_id<>d THEN RETURN todo_v3.life_result('conflict','timer-owner-conflict',NULL,NULL);END IF;
   IF focus_end<coalesce(f.clock_at,f.started_at) THEN RETURN todo_v3.life_result('rejected','invalid-focus-duration',NULL,NULL);END IF;
   pause_total:=f.paused_ms+CASE WHEN f.paused_at IS NULL THEN 0 ELSE (extract(epoch FROM focus_end-f.paused_at)*1000)::bigint END;
   IF typ IN('focus.pause','focus.resume') THEN
    IF (typ='focus.pause' AND f.paused_at IS NOT NULL) OR (typ='focus.resume' AND f.paused_at IS NULL) THEN RETURN todo_v3.life_result('conflict','timer-phase-conflict',NULL,NULL);END IF;
    UPDATE todo_v3.focus_sessions SET paused_at=CASE WHEN typ='focus.pause' THEN focus_end ELSE NULL END,paused_ms=pause_total,clock_at=focus_end,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;
   ELSE
    IF typ='focus.finish' AND extract(epoch FROM focus_end-f.started_at)*1000-pause_total NOT BETWEEN 60000 AND 86400000 THEN RETURN todo_v3.life_result('rejected','invalid-focus-duration',NULL,NULL);END IF;
    UPDATE todo_v3.focus_sessions SET ended_at=focus_end,status=CASE WHEN typ='focus.finish' THEN 'finished' ELSE 'cancelled' END,paused_at=NULL,paused_ms=pause_total,clock_at=CASE WHEN f.clock_at IS NULL THEN NULL ELSE focus_end END,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;
   END IF;
   body:=todo_v3.life_json(w,command_id);
  END IF;
 ELSIF typ IN('series.create','series.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='series.create' THEN ARRAY['type','id','listId','frequency','interval','startsOn','endsOn','title','notes','priority'] ELSE ARRAY['type','id','baseRevision','listId','frequency','interval','startsOn','endsOn','title','notes','priority','archived'] END || CASE WHEN c?'options' THEN ARRAY['options'] ELSE '{}'::text[] END || CASE WHEN c?'periodDays' THEN ARRAY['periodDays'] ELSE '{}'::text[] END) THEN RAISE EXCEPTION 'invalid series';END IF;
  parent:=todo_v3.wire_id(c->'listId');freq:=todo_v3.wire_text(c->'frequency',20,true);interval_value:=todo_v3.wire_int(c->'interval',1,365);
  first_day:=todo_v3.wire_day(c->'startsOn');last_day:=CASE WHEN c->'endsOn'='null'::jsonb THEN NULL ELSE todo_v3.wire_day(c->'endsOn') END;
  title_value:=todo_v3.wire_text(c->'title',1000,true);notes_value:=todo_v3.wire_text(c->'notes',100000,false);priority_value:=todo_v3.wire_int(c->'priority',0,3);
  opts:=c->'options';period_value:=CASE WHEN c?'periodDays' AND c->'periodDays'<>'null'::jsonb THEN todo_v3.wire_int(c->'periodDays',1,3660) ELSE NULL END;
  IF freq NOT IN('daily','weekly','monthly','completion','workdays','weekdays','monthly-rule') OR last_day<first_day OR NOT coalesce(todo_v3.valid_series_options(freq,opts),false) THEN RAISE EXCEPTION 'invalid series rule' USING ERRCODE='22023';END IF;
  IF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent) THEN RETURN todo_v3.life_result('rejected','list-not-found',NULL,NULL);END IF;
  IF typ='series.create' THEN
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'series');
   INSERT INTO todo_v3.series(workspace_id,id,list_id,frequency,interval_days,starts_on,ends_on,title,notes,priority,rule_options,period_days,auto_next_day) VALUES(w,command_id,parent,freq,interval_value,first_day,last_day,title_value,notes_value,priority_value,opts,period_value,CASE WHEN coalesce((opts->>'automatic')::boolean,false) THEN first_day ELSE NULL END) RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');IF jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archive';END IF;flag:=(c->>'archived')::boolean;
   SELECT * INTO sr FROM todo_v3.series WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','series-not-found',NULL,NULL);END IF;
   IF sr.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   IF (sr.frequency='completion') IS DISTINCT FROM (freq='completion') THEN RETURN todo_v3.life_result('rejected','series-mode-immutable',NULL,NULL);END IF;
   rev:=sr.revision;IF NOT c?'periodDays' THEN period_value:=sr.period_days;END IF;
   IF (sr.list_id,sr.frequency,sr.interval_days,sr.starts_on,sr.ends_on,sr.title,sr.notes,sr.priority,sr.archived,sr.rule_options,sr.period_days) IS DISTINCT FROM (parent,freq,interval_value,first_day,last_day,title_value,notes_value,priority_value,flag,opts,period_value) THEN
    UPDATE todo_v3.series SET list_id=parent,frequency=freq,interval_days=interval_value,starts_on=first_day,ends_on=last_day,title=title_value,notes=notes_value,priority=priority_value,archived=flag,rule_options=opts,period_days=period_value,auto_next_day=CASE WHEN NOT coalesce((opts->>'automatic')::boolean,false) THEN NULL WHEN (sr.frequency,sr.interval_days,sr.starts_on,sr.ends_on,sr.rule_options) IS DISTINCT FROM (freq,interval_value,first_day,last_day,opts) OR sr.auto_next_day IS NULL THEN first_day ELSE sr.auto_next_day END,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
   END IF;
  END IF;
 ELSIF typ='series.materialize' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','seriesId','seriesRevision','day']) THEN RAISE EXCEPTION 'invalid occurrence';END IF;
  parent:=todo_v3.wire_id(c->'seriesId');br:=todo_v3.wire_revision(c->'seriesRevision');day_value:=todo_v3.wire_day(c->'day');
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) OR EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND series_id=parent AND ((occurrence_mode='fixed' AND occurrence_day=day_value) OR (occurrence_mode='completion' AND previous_id IS NULL))) THEN RETURN todo_v3.life_result('conflict','occurrence-exists',NULL,NULL);END IF;
  SELECT * INTO sr FROM todo_v3.series WHERE workspace_id=w AND id=parent;
  IF NOT FOUND OR sr.archived THEN RETURN todo_v3.life_result('rejected','series-not-active',NULL,NULL);END IF;
  IF sr.revision<>br THEN RETURN todo_v3.life_result('conflict','series-revision-conflict',NULL,NULL);END IF;
  IF NOT todo_v3.occurs_on(sr.frequency,sr.interval_days,sr.starts_on,sr.ends_on,day_value,sr.rule_options) THEN RETURN todo_v3.life_result('rejected','invalid-occurrence-date',NULL,NULL);END IF;
  period_body:=todo_v3.inherited_period(sr.period_days,day_value);IF sr.period_days IS NOT NULL AND period_body IS NULL THEN RETURN todo_v3.life_result('rejected','period-out-of-range',NULL,NULL);END IF;
  INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'task');
  INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at,start_value,series_id,occurrence_day,rule_revision,occurrence_mode,task_period)
   VALUES(w,command_id,sr.list_id,sr.title,sr.notes,sr.priority,'pending',now_at,now_at,jsonb_build_object('kind','date','date',day_value),parent,day_value,br,CASE WHEN sr.frequency='completion' THEN 'completion' ELSE 'fixed' END,period_body) RETURNING * INTO t;
  rev:=t.revision;body:=todo_v3.task_json(t);
 ELSIF typ='series.advance' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','seriesRevision','completedOn','nextId']) THEN RAISE EXCEPTION 'invalid advance';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');completed_day:=todo_v3.wire_day(c->'completedOn');
  next_id:=CASE WHEN c->'nextId'='null'::jsonb THEN NULL ELSE todo_v3.wire_id(c->'nextId') END;
  IF next_id=command_id THEN RAISE EXCEPTION 'invalid successor identity';END IF;
  SELECT * INTO t FROM todo_v3.tasks WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND OR t.occurrence_mode IS DISTINCT FROM 'completion' THEN RETURN todo_v3.life_result('rejected','completion-occurrence-required',NULL,NULL);END IF;
  IF t.revision<>br OR t.status<>'pending' THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
  SELECT * INTO sr FROM todo_v3.series WHERE workspace_id=w AND id=t.series_id;
  IF NOT FOUND OR sr.frequency<>'completion' THEN RETURN todo_v3.life_result('rejected','series-not-found',NULL,NULL);END IF;
  IF sr.revision<>todo_v3.wire_revision(c->'seriesRevision') THEN RETURN todo_v3.life_result('conflict','series-revision-conflict',NULL,NULL);END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.task_dependencies dep JOIN todo_v3.tasks dep_task ON dep_task.workspace_id=dep.workspace_id AND dep_task.id=dep.dependency_id WHERE dep.workspace_id=w AND dep.task_id=command_id AND dep_task.status<>'completed') THEN RETURN todo_v3.life_result('rejected','dependency-blocked',NULL,NULL);END IF;
  next_day:=completed_day+sr.interval_days;
  IF sr.archived OR next_day>DATE '9998-12-31' OR sr.ends_on IS NOT NULL AND next_day>sr.ends_on THEN next_day:=NULL;END IF;
  IF (next_day IS NULL) IS DISTINCT FROM (next_id IS NULL) THEN RETURN todo_v3.life_result('rejected','successor-required',NULL,NULL);END IF;
  IF next_id IS NOT NULL AND (EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=next_id) OR EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND series_id=sr.id AND previous_id=command_id)) THEN RETURN todo_v3.life_result('conflict','occurrence-exists',NULL,NULL);END IF;
  period_body:=todo_v3.inherited_period(sr.period_days,next_day);IF next_id IS NOT NULL AND sr.period_days IS NOT NULL AND period_body IS NULL THEN RETURN todo_v3.life_result('rejected','period-out-of-range',NULL,NULL);END IF;
  UPDATE todo_v3.tasks SET status='completed',completed_at=greatest(now_at,updated_at),updated_at=greatest(now_at,updated_at),occurrence_completed_on=completed_day,revision=revision+1,lifecycle_rev=revision+1 WHERE workspace_id=w AND id=command_id RETURNING * INTO t;
  rev:=t.revision;body:=todo_v3.task_json(t);
  IF next_id IS NOT NULL THEN
   INSERT INTO todo_v3.entity_ids VALUES(w,next_id,'task');
   INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at,start_value,series_id,occurrence_day,rule_revision,occurrence_mode,previous_id,manual_progress,task_period)
    VALUES(w,next_id,sr.list_id,sr.title,sr.notes,sr.priority,'pending',now_at,now_at,jsonb_build_object('kind','date','date',next_day),sr.id,next_day,sr.revision,'completion',command_id,CASE WHEN t.manual_progress IS NULL THEN NULL ELSE 0 END,period_body) RETURNING * INTO successor;
   body:=jsonb_build_array(body,todo_v3.task_json(successor));
  END IF;
 ELSIF typ='task.points' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','points']) THEN RAISE EXCEPTION 'invalid points';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');amount_value:=todo_v3.wire_int(c->'points',-99999,99999);
  SELECT * INTO t FROM todo_v3.tasks WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','task-not-found',NULL,NULL);END IF;
  IF t.revision<>br OR t.status='deleted' THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
  rev:=t.revision;
  IF t.points<>amount_value THEN UPDATE todo_v3.tasks SET points=amount_value,updated_at=greatest(now_at,updated_at),revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING * INTO t;rev:=t.revision;body:=todo_v3.task_json(t);END IF;
 ELSIF typ IN('reward.create','reward.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='reward.create' THEN ARRAY['type','id','name','cost'] ELSE ARRAY['type','id','baseRevision','name','cost','archived'] END) THEN RAISE EXCEPTION 'invalid reward';END IF;
  name_value:=todo_v3.wire_text(c->'name',100,true);amount_value:=todo_v3.wire_int(c->'cost',1,99999);
  IF typ='reward.create' THEN
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'reward');INSERT INTO todo_v3.rewards(workspace_id,id,name,cost) VALUES(w,command_id,name_value,amount_value) RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');IF jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archive';END IF;flag:=(c->>'archived')::boolean;
   SELECT * INTO rw FROM todo_v3.rewards WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','reward-not-found',NULL,NULL);END IF;
   IF rw.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   rev:=rw.revision;
   IF (rw.name,rw.cost,rw.archived) IS DISTINCT FROM (name_value,amount_value,flag) THEN UPDATE todo_v3.rewards SET name=name_value,cost=amount_value,archived=flag,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);END IF;
  END IF;
 ELSIF typ='reward.redeem' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','rewardId','rewardRevision']) THEN RAISE EXCEPTION 'invalid redemption';END IF;
  parent:=todo_v3.wire_id(c->'rewardId');br:=todo_v3.wire_revision(c->'rewardRevision');
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
  SELECT * INTO rw FROM todo_v3.rewards WHERE workspace_id=w AND id=parent;
  IF NOT FOUND OR rw.archived THEN RETURN todo_v3.life_result('rejected','reward-not-active',NULL,NULL);END IF;
  IF rw.revision<>br THEN RETURN todo_v3.life_result('conflict','reward-revision-conflict',NULL,NULL);END IF;
  IF (SELECT coalesce(sum(points),0) FROM todo_v3.tasks WHERE workspace_id=w AND status='completed' AND points<>0)-(SELECT coalesce(sum(cost),0) FROM todo_v3.redemptions WHERE workspace_id=w AND refunded_at IS NULL)<rw.cost THEN RETURN todo_v3.life_result('rejected','insufficient-points',NULL,NULL);END IF;
  INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'redemption');INSERT INTO todo_v3.redemptions(workspace_id,id,reward_id,name,cost,created_at) VALUES(w,command_id,parent,rw.name,rw.cost,now_at) RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
 ELSIF typ='reward.refund' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision']) THEN RAISE EXCEPTION 'invalid refund';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');SELECT * INTO rd FROM todo_v3.redemptions WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','redemption-not-found',NULL,NULL);END IF;
  IF rd.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
  rev:=rd.revision;
  IF rd.refunded_at IS NULL THEN UPDATE todo_v3.redemptions SET refunded_at=greatest(now_at,created_at),revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);END IF;
 ELSE RAISE EXCEPTION 'unsupported life command';
 END IF;
 RETURN todo_v3.life_result('accepted',NULL,body,rev);
END $$;
CREATE OR REPLACE FUNCTION todo_v3.push(actor uuid,op jsonb,internal_member boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE w uuid;d uuid;o uuid;g bigint;h bigint;now_at timestamptz; c jsonb; typ text;target uuid; parent_list uuid; p jsonb; r todo_v3.tasks%ROWTYPE; l todo_v3.lists%ROWTYPE; prior todo_v3.receipts%ROWTYPE; status text:='accepted'; reason text; change jsonb; result jsonb; br bigint; entity_revision bigint; dep jsonb; dep_row todo_v3.receipts%ROWTYPE; life jsonb; catalog_kind text; catalog jsonb; ck todo_v3.checklist_items%ROWTYPE; rem todo_v3.reminders%ROWTYPE; sec uuid; par uuid; tag_ids uuid[]; dependency_ids uuid[]; folder uuid; batch_ids uuid[]; batch jsonb; member jsonb; member_id uuid; member_rev bigint; undo_patch jsonb; undo_row todo_v3.receipts%ROWTYPE; tx_member jsonb; tx_result jsonb; tx_changes jsonb; tx_ids uuid[]; tx_id uuid; config jsonb; affected uuid[]; stage_value text; custom_value text; status_option jsonb;
BEGIN
 IF NOT coalesce(todo_v3.exact(op,ARRAY['protocolVersion','workspaceId','deviceId','generation','operationId','predecessor','command']),false) OR op->'protocolVersion' IS DISTINCT FROM '1'::jsonb OR jsonb_typeof(op->'generation') IS DISTINCT FROM 'string' OR (op->>'generation') !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid protocol' USING ERRCODE='22023'; END IF;
 w:=(op->>'workspaceId')::uuid;d:=(op->>'deviceId')::uuid;o:=(op->>'operationId')::uuid;g:=(op->>'generation')::bigint;
 IF op->>'workspaceId' IS DISTINCT FROM w::text OR op->>'deviceId' IS DISTINCT FROM d::text OR op->>'operationId' IS DISTINCT FROM o::text THEN RAISE EXCEPTION 'invalid identity'; END IF;
 -- Per-workspace lock serializes commit cursor allocation and revocation.
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501'; END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,true);
 SELECT * INTO prior FROM todo_v3.receipts WHERE workspace_id=w AND operation_id=o;
 IF FOUND THEN
  IF prior.device_id<>d OR prior.generation<>g OR prior.request IS DISTINCT FROM op THEN RAISE EXCEPTION 'operation identity reused' USING ERRCODE='22023'; END IF;
  RETURN prior.receipt;
 END IF;
 c:=op->'command';typ:=c->>'type';target:=(c->>'id')::uuid;
 IF target IS NULL OR c->>'id' IS DISTINCT FROM target::text THEN RAISE EXCEPTION 'invalid entity identity'; END IF;
 IF internal_member IS NULL OR internal_member AND (typ IN('transaction.apply','list.reorder','list.statusConfig','task.completeBatch','series.advance','focus.advance','focus.finishHabit','task.undoEdit','checklist.append','checklist.reorderWindow','section.delete','section.migrateDelete') OR op->'predecessor' IS DISTINCT FROM 'null'::jsonb) THEN RAISE EXCEPTION 'invalid transaction member' USING ERRCODE='22023';END IF;
 dep:=op->'predecessor';
 IF dep IS DISTINCT FROM 'null'::jsonb THEN
  IF typ IN('transaction.apply','task.completeBatch','series.advance','focus.finishHabit','list.reorder','list.statusConfig','task.undoEdit','checklist.reorderWindow','section.migrateDelete') THEN RAISE EXCEPTION 'batch requires confirmed inputs';END IF;
  IF NOT coalesce(todo_v3.exact(dep,ARRAY['operationId','entityRevision']),false) OR jsonb_typeof(dep->'entityRevision') IS DISTINCT FROM 'string' OR dep->>'entityRevision' !~ '^[1-9][0-9]{0,18}$' OR dep->>'operationId'=o::text OR c->>'baseRevision' IS DISTINCT FROM dep->>'entityRevision' THEN RAISE EXCEPTION 'invalid predecessor';END IF;
  SELECT * INTO dep_row FROM todo_v3.receipts WHERE workspace_id=w AND operation_id=(dep->>'operationId')::uuid;
  IF NOT FOUND OR dep_row.device_id<>d OR dep_row.generation<>g OR dep_row.request->'command'->>'id' IS DISTINCT FROM target::text OR dep_row.receipt->>'status' IS DISTINCT FROM 'accepted' OR dep_row.receipt->>'entityRevision' IS DISTINCT FROM dep->>'entityRevision' THEN status:='conflict';reason:='predecessor-conflict';END IF;
 END IF;
 now_at:=date_trunc('milliseconds',clock_timestamp());
 IF reason IS NOT NULL THEN
  -- Immutable causal request failed: record a terminal receipt, never rebase.
  NULL;
 ELSIF typ='transaction.apply' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','commands']) OR jsonb_typeof(c->'commands') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid transaction' USING ERRCODE='22023';END IF;
  IF jsonb_array_length(c->'commands') NOT BETWEEN 2 AND 50 OR c->'commands'->0->>'id' IS DISTINCT FROM target::text OR octet_length(c::text)>524288 THEN RAISE EXCEPTION 'invalid transaction budget or anchor' USING ERRCODE='22023';END IF;
  tx_ids:='{}'::uuid[];
  FOR tx_member IN SELECT value FROM jsonb_array_elements(c->'commands') LOOP
   tx_id:=todo_v3.wire_id(tx_member->'id');
   IF tx_member->>'type' IS NULL OR tx_member->>'type' IN('transaction.apply','list.reorder','list.statusConfig','task.completeBatch','series.advance','focus.advance','focus.finishHabit','task.undoEdit','checklist.append','checklist.reorderWindow','section.delete','section.migrateDelete') OR (tx_member->>'type'='template.instantiate' AND tx_member?'checklistIds') OR tx_id=ANY(tx_ids) THEN RAISE EXCEPTION 'invalid transaction member' USING ERRCODE='22023';END IF;
   tx_ids:=array_append(tx_ids,tx_id);
  END LOOP;
  tx_changes:='[]'::jsonb;
  BEGIN
   FOR tx_member IN SELECT value FROM jsonb_array_elements(c->'commands') LOOP
    tx_result:=todo_v3.push(actor,jsonb_set(op,'{command}',tx_member),true);
    IF tx_result->>'status'<>'accepted' THEN
     status:=tx_result->>'status';reason:=tx_result->>'reason';
     RAISE EXCEPTION 'transaction rejected' USING ERRCODE='PZ001';
    END IF;
    IF (tx_member->>'id')::uuid=target THEN entity_revision:=(tx_result->>'entityRevision')::bigint;END IF;
    IF tx_result->'change' IS DISTINCT FROM 'null'::jsonb THEN
     IF tx_result->'change'->>'id' IS DISTINCT FROM tx_member->>'id' THEN RAISE EXCEPTION 'unexpected transaction target';END IF;
     tx_changes:=tx_changes||jsonb_build_array(tx_result->'change');
    END IF;
   END LOOP;
   IF jsonb_array_length(tx_changes)>0 THEN change:=tx_changes;END IF;
  EXCEPTION WHEN SQLSTATE 'PZ001' THEN
   -- Roll back every member; keep only the terminal outer receipt.
   change:=NULL;entity_revision:=NULL;
  END;
 ELSIF typ IN('smart-list.create','smart-list.edit','calendar.create','calendar.edit','template.create','template.edit','template.instantiate','field.create','field.edit','field-value.create','field-value.edit','attachment.create','attachment.archive') THEN
  life:=todo_v3.extension_apply(w,c,now_at);
  status:=life->>'status';reason:=life->>'reason';entity_revision:=(life->>'revision')::bigint;change:=nullif(life->'change','null'::jsonb);
 ELSIF typ IN('habit.create','habit.edit','habit.target','habit.reminder','habit.rhythm','habit.plan','habit.lifecycle','habit.checkin','habit.correct','habit.increment','habit.logAdjust','focus.start','focus.finishHabit','focus.advance','focus.pause','focus.resume','focus.finish','focus.cancel','focus.takeover','series.create','series.edit','series.materialize','series.advance','task.points','reward.create','reward.edit','reward.redeem','reward.refund') THEN
  life:=todo_v3.life_apply(w,d,c,now_at);
  status:=life->>'status';reason:=life->>'reason';entity_revision:=(life->>'revision')::bigint;change:=nullif(life->'change','null'::jsonb);
 ELSIF typ='list.create' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','name']||CASE WHEN c?'appearance' THEN ARRAY['appearance'] ELSE '{}'::text[] END) OR jsonb_typeof(c->'name') IS DISTINCT FROM 'string' OR char_length(c->>'name') NOT BETWEEN 1 AND 200 OR c->>'name' !~ '[^[:space:]]' OR c?'appearance' AND NOT todo_v3.valid_list_appearance(c->'appearance') THEN RAISE EXCEPTION 'invalid list'; END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'list'); INSERT INTO todo_v3.lists(workspace_id,id,name,appearance) VALUES(w,target,c->>'name',c->'appearance') RETURNING * INTO l;change:=todo_v3.list_json(l);END IF;
 ELSIF typ IN('folder.create','tag.create','section.create') THEN
  IF NOT coalesce(todo_v3.exact(c,CASE WHEN typ='section.create' THEN ARRAY['type','id','name','listId'] ELSE ARRAY['type','id','name']||CASE WHEN c?'color' THEN ARRAY['color'] ELSE '{}'::text[] END END),false) OR jsonb_typeof(c->'name') IS DISTINCT FROM 'string' OR char_length(c->>'name') NOT BETWEEN 1 AND 200 OR c->>'name' !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid catalog';END IF;
  IF c?'color' AND (jsonb_typeof(c->'color') IS DISTINCT FROM 'string' OR char_length(c->>'color')<>7 OR c->>'color' !~ '^#[0-9a-f]{6}$') THEN RAISE EXCEPTION 'invalid catalog color';END IF;
  IF typ='section.create' THEN
   parent_list:=(c->>'listId')::uuid;
   IF parent_list IS NULL OR c->>'listId' IS DISTINCT FROM parent_list::text THEN RAISE EXCEPTION 'invalid list identity';END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSIF typ='section.create' AND NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent_list) THEN status:='rejected';reason:='list-not-found';
  ELSE
   catalog_kind:=split_part(typ,'.',1);INSERT INTO todo_v3.entity_ids VALUES(w,target,catalog_kind);
   IF catalog_kind='folder' THEN INSERT INTO todo_v3.folders(workspace_id,id,name,color) VALUES(w,target,c->>'name',c->>'color');
   ELSIF catalog_kind='tag' THEN INSERT INTO todo_v3.tags(workspace_id,id,name,color) VALUES(w,target,c->>'name',c->>'color');
   ELSE INSERT INTO todo_v3.sections(workspace_id,id,list_id,name) VALUES(w,target,parent_list,c->>'name');END IF;
   change:=todo_v3.catalog_json(w,target);entity_revision:=1;
  END IF;
 ELSIF typ='list.statusConfig' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','config','members']) OR NOT coalesce(todo_v3.valid_status_config(c->'config'),false) OR jsonb_typeof(c->'members') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid status migration' USING ERRCODE='22023';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');config:=c->'config';
  IF jsonb_array_length(c->'members')>100 THEN RAISE EXCEPTION 'invalid status migration size' USING ERRCODE='22023';END IF;
  batch_ids:='{}'::uuid[];
  FOR member IN SELECT value FROM jsonb_array_elements(c->'members') LOOP
   IF NOT todo_v3.exact(member,ARRAY['id','baseRevision']) THEN RAISE EXCEPTION 'invalid status member' USING ERRCODE='22023';END IF;
   member_id:=todo_v3.wire_id(member->'id');member_rev:=todo_v3.wire_revision(member->'baseRevision');
   IF member_id=target OR member_id=ANY(batch_ids) THEN RAISE EXCEPTION 'duplicate status member' USING ERRCODE='22023';END IF;
   batch_ids:=array_append(batch_ids,member_id);
  END LOOP;
  SELECT * INTO l FROM todo_v3.lists WHERE workspace_id=w AND id=target;
  IF NOT FOUND THEN status:='rejected';reason:='list-not-found';
  ELSIF l.revision<>br THEN status:='conflict';reason:='revision-conflict';
  ELSE
   SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO affected FROM (SELECT t.id FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.list_id=target AND t.custom_stage_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(config->'rows') x WHERE x->>'id'=t.custom_stage_id AND x->>'stage'=t.pending_stage) LIMIT 101) z;
   IF affected IS DISTINCT FROM ARRAY(SELECT unnest(batch_ids) ORDER BY 1) OR EXISTS(SELECT 1 FROM jsonb_array_elements(c->'members') m JOIN todo_v3.tasks t ON t.workspace_id=w AND t.id=(m->>'id')::uuid WHERE t.revision<>(m->>'baseRevision')::bigint) THEN status:='conflict';reason:='status-membership-conflict';
   ELSE
    entity_revision:=br;tx_changes:='[]'::jsonb;
    IF coalesce(l.status_config,'{"rows":[],"defaultId":null}'::jsonb) IS DISTINCT FROM config THEN
     UPDATE todo_v3.lists SET status_config=CASE WHEN jsonb_array_length(config->'rows')=0 THEN NULL ELSE config END,revision=revision+1 WHERE workspace_id=w AND id=target RETURNING * INTO l;
     entity_revision:=l.revision;tx_changes:=jsonb_build_array(todo_v3.list_json(l));
    END IF;
    FOR r IN UPDATE todo_v3.tasks SET custom_stage_id=NULL,revision=revision+1,updated_at=greatest(now_at,updated_at) WHERE workspace_id=w AND id=ANY(affected) RETURNING * LOOP
     tx_changes:=tx_changes||jsonb_build_array(todo_v3.task_json(r));
    END LOOP;
    IF jsonb_array_length(tx_changes)>0 THEN change:=tx_changes;END IF;
   END IF;
  END IF;
 ELSIF typ='task.plan' THEN
  IF NOT todo_v3.exact(c- 'start',ARRAY['type','id','baseRevision','plan']) OR (c->'plan'<>'null'::jsonb AND NOT coalesce(todo_v3.valid_task_plan(c->'plan'),false)) OR (c?'start' AND (c->'plan'='null'::jsonb OR c->'start'->>'kind' IS DISTINCT FROM 'floating' OR NOT coalesce(todo_v3.valid_temporal(c->'start'),false))) THEN RAISE EXCEPTION 'invalid task plan' USING ERRCODE='22023';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');p:=nullif(c->'plan','null'::jsonb);
  SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
  IF NOT FOUND THEN status:='rejected';reason:='task-not-found';
  ELSIF r.revision<>br THEN status:='conflict';reason:='revision-conflict';
  ELSIF r.status<>'pending' THEN status:='conflict';reason:='lifecycle-conflict';
  ELSIF r.plan->'locked'='true'::jsonb AND (p IS NULL OR (r.plan-'locked') IS DISTINCT FROM (p-'locked') OR (c?'start' AND c->'start' IS DISTINCT FROM r.start_value)) THEN status:='conflict';reason:='plan-locked';
  ELSIF r.plan IS DISTINCT FROM p OR (c?'start' AND c->'start' IS DISTINCT FROM r.start_value) THEN
   UPDATE todo_v3.tasks SET plan=p,start_value=coalesce(c->'start',r.start_value),revision=revision+1,updated_at=greatest(now_at,updated_at) WHERE workspace_id=w AND id=target RETURNING * INTO r;
   change:=todo_v3.task_json(r);
  END IF;
 ELSIF typ='task.stage' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','listRevision','value']) OR jsonb_typeof(c->'value') IS DISTINCT FROM 'string' OR (c->>'value' NOT IN('todo','doing') AND c->>'value' !~ '^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN RAISE EXCEPTION 'invalid task stage' USING ERRCODE='22023';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');member_rev:=todo_v3.wire_revision(c->'listRevision');
  SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
  IF NOT FOUND THEN status:='rejected';reason:='task-not-found';
  ELSIF r.status<>'pending' OR r.revision<>br THEN status:='conflict';reason:='revision-conflict';
  ELSE
   SELECT * INTO l FROM todo_v3.lists WHERE workspace_id=w AND id=r.list_id;
   IF NOT FOUND OR l.revision<>member_rev THEN status:='conflict';reason:='status-config-conflict';
   ELSE
    stage_value:=NULL;custom_value:=NULL;
    IF c->>'value'='doing' THEN stage_value:='doing';
    ELSIF c->>'value'='todo' AND l.status_config->>'defaultId' IS NULL THEN stage_value:='todo';
    ELSE SELECT x INTO status_option FROM jsonb_array_elements(coalesce(l.status_config->'rows','[]'::jsonb)) x WHERE x->>'id'=c->>'value';IF FOUND THEN stage_value:=status_option->>'stage';custom_value:=status_option->>'id';END IF;
    END IF;
    IF stage_value IS NULL THEN status:='rejected';reason:='invalid-task-stage';
    ELSIF (r.pending_stage,r.custom_stage_id) IS DISTINCT FROM (stage_value,custom_value) THEN
     UPDATE todo_v3.tasks SET pending_stage=stage_value,custom_stage_id=custom_value,revision=revision+1,updated_at=greatest(now_at,updated_at) WHERE workspace_id=w AND id=target RETURNING * INTO r;
     change:=todo_v3.task_json(r);
    END IF;
   END IF;
  END IF;
 ELSIF typ='section.migrateDelete' THEN
  IF NOT coalesce(todo_v3.exact(c,ARRAY['type','id','baseRevision','members']),false) OR jsonb_typeof(c->'members') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid section migration';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');
  IF jsonb_array_length(c->'members') NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid section migration size';END IF;
  batch_ids:='{}'::uuid[];
  FOR member IN SELECT value FROM jsonb_array_elements(c->'members') LOOP
   IF NOT todo_v3.exact(member,ARRAY['id','baseRevision']) THEN RAISE EXCEPTION 'invalid section member';END IF;
   member_id:=todo_v3.wire_id(member->'id');member_rev:=todo_v3.wire_revision(member->'baseRevision');
   IF member_id=target OR member_id=ANY(batch_ids) THEN RAISE EXCEPTION 'duplicate section member';END IF;
   batch_ids:=array_append(batch_ids,member_id);
  END LOOP;
  catalog:=todo_v3.catalog_json(w,target);
  IF catalog IS NULL OR catalog->>'kind'<>'section' THEN status:='rejected';reason:='section-not-found';
  ELSIF (catalog->>'revision')::bigint<>br THEN status:='conflict';reason:='revision-conflict';
  ELSE
   SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO affected FROM (SELECT t.id FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.list_id=(catalog->>'listId')::uuid AND t.section_id=target LIMIT 101) z;
   IF affected IS DISTINCT FROM ARRAY(SELECT unnest(batch_ids) ORDER BY 1) OR EXISTS(SELECT 1 FROM jsonb_array_elements(c->'members') m JOIN todo_v3.tasks t ON t.workspace_id=w AND t.id=(m->>'id')::uuid WHERE t.revision<>(m->>'baseRevision')::bigint) THEN status:='conflict';reason:='section-membership-conflict';
   ELSE
    entity_revision:=br+1;
    tx_changes:=jsonb_build_array(jsonb_build_object('kind','section-tombstone','id',target,'workspaceId',w,'revision',entity_revision::text));
    FOR r IN UPDATE todo_v3.tasks SET section_id=NULL,revision=revision+1,updated_at=greatest(now_at,updated_at) WHERE workspace_id=w AND id=ANY(affected) RETURNING * LOOP
     tx_changes:=tx_changes||jsonb_build_array(todo_v3.task_json(r));
    END LOOP;
    INSERT INTO todo_v3.child_tombstones(workspace_id,id,kind,revision) VALUES(w,target,'section',entity_revision);
    DELETE FROM todo_v3.sections WHERE workspace_id=w AND id=target;
    change:=tx_changes;
   END IF;
  END IF;
 ELSIF typ='section.delete' THEN
  IF NOT coalesce(todo_v3.exact(c,ARRAY['type','id','baseRevision']),false) THEN RAISE EXCEPTION 'invalid section delete';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');catalog:=todo_v3.catalog_json(w,target);
  IF catalog IS NULL OR catalog->>'kind'<>'section' THEN status:='rejected';reason:='section-not-found';
  ELSIF (catalog->>'revision')::bigint<>br THEN status:='conflict';reason:='revision-conflict';
  ELSIF EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND list_id=(catalog->>'listId')::uuid AND section_id=target) THEN status:='rejected';reason:='section-not-empty';
  ELSE
   entity_revision:=br+1;
   INSERT INTO todo_v3.child_tombstones(workspace_id,id,kind,revision) VALUES(w,target,'section',entity_revision);
   DELETE FROM todo_v3.sections WHERE workspace_id=w AND id=target;
   change:=jsonb_build_object('kind','section-tombstone','id',target,'workspaceId',w,'revision',entity_revision::text);
  END IF;
 ELSIF typ='catalog.color' THEN
  IF NOT coalesce(todo_v3.exact(c,ARRAY['type','id','baseRevision','color']),false) OR c->'color' IS DISTINCT FROM 'null'::jsonb AND (jsonb_typeof(c->'color') IS DISTINCT FROM 'string' OR char_length(c->>'color')<>7 OR c->>'color' !~ '^#[0-9a-f]{6}$') THEN RAISE EXCEPTION 'invalid catalog color';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');catalog:=todo_v3.catalog_json(w,target);
  IF catalog IS NULL THEN status:='rejected';reason:='entity-not-found';
  ELSIF (catalog->>'revision')::bigint<>br THEN status:='conflict';reason:='revision-conflict';
  ELSIF catalog->>'kind' NOT IN('folder','tag') THEN status:='rejected';reason:='invalid catalog';
  ELSE
   entity_revision:=br;
   IF catalog->>'color' IS DISTINCT FROM c->>'color' THEN
    IF catalog->>'kind'='folder' THEN UPDATE todo_v3.folders SET color=c->>'color',revision=revision+1 WHERE workspace_id=w AND id=target;
    ELSE UPDATE todo_v3.tags SET color=c->>'color',revision=revision+1 WHERE workspace_id=w AND id=target;END IF;
    change:=todo_v3.catalog_json(w,target);entity_revision:=br+1;
   END IF;
  END IF;
 ELSIF typ='list.appearance' THEN
  IF NOT coalesce(todo_v3.exact(c,ARRAY['type','id','baseRevision','appearance']),false) OR c->'appearance' IS DISTINCT FROM 'null'::jsonb AND NOT todo_v3.valid_list_appearance(c->'appearance') THEN RAISE EXCEPTION 'invalid list appearance';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');
  SELECT * INTO l FROM todo_v3.lists WHERE workspace_id=w AND id=target;
  IF NOT FOUND THEN status:='rejected';reason:=CASE WHEN EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN 'list-not-found' ELSE 'entity-not-found' END;
  ELSIF l.revision<>br THEN status:='conflict';reason:='revision-conflict';
  ELSE
   entity_revision:=br;
   IF l.appearance IS DISTINCT FROM nullif(c->'appearance','null'::jsonb) THEN
    UPDATE todo_v3.lists SET appearance=nullif(c->'appearance','null'::jsonb),revision=revision+1 WHERE workspace_id=w AND id=target RETURNING * INTO l;
    change:=todo_v3.list_json(l);entity_revision:=l.revision;
   END IF;
  END IF;
 ELSIF typ IN('catalog.rename','list.organize') THEN
  IF jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid base revision';END IF;
  br:=(c->>'baseRevision')::bigint;
  IF typ='catalog.rename' THEN
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','name']) OR jsonb_typeof(c->'name') IS DISTINCT FROM 'string' OR char_length(c->>'name') NOT BETWEEN 1 AND 200 OR c->>'name' !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid catalog rename';END IF;
  ELSE
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','folderId']) THEN RAISE EXCEPTION 'invalid list organization';END IF;
   folder:=(c->>'folderId')::uuid;
   IF folder IS NOT NULL AND c->>'folderId' IS DISTINCT FROM folder::text THEN RAISE EXCEPTION 'invalid folder identity';END IF;
  END IF;
  catalog:=todo_v3.catalog_json(w,target);
  IF catalog IS NULL THEN status:='rejected';reason:='entity-not-found';
  ELSIF (catalog->>'revision')::bigint<>br THEN status:='conflict';reason:='revision-conflict';
  ELSIF typ='list.organize' AND catalog->>'kind'<>'list' THEN status:='rejected';reason:='list-not-found';
  ELSIF typ='list.organize' AND folder IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.folders WHERE workspace_id=w AND id=folder) THEN status:='rejected';reason:='folder-not-found';
  ELSE
   entity_revision:=br;
   IF typ='catalog.rename' AND catalog->>'name' IS DISTINCT FROM c->>'name' THEN
    CASE catalog->>'kind'
    WHEN 'folder' THEN UPDATE todo_v3.folders SET name=c->>'name',revision=revision+1 WHERE workspace_id=w AND id=target;
    WHEN 'tag' THEN UPDATE todo_v3.tags SET name=c->>'name',revision=revision+1 WHERE workspace_id=w AND id=target;
    WHEN 'section' THEN UPDATE todo_v3.sections SET name=c->>'name',revision=revision+1 WHERE workspace_id=w AND id=target;
    WHEN 'list' THEN UPDATE todo_v3.lists SET name=c->>'name',revision=revision+1 WHERE workspace_id=w AND id=target;
    END CASE;
    change:=todo_v3.catalog_json(w,target);entity_revision:=br+1;
   ELSIF typ='list.organize' AND catalog->'folderId' IS DISTINCT FROM c->'folderId' THEN
    UPDATE todo_v3.lists SET folder_id=folder,revision=revision+1 WHERE workspace_id=w AND id=target;
    change:=todo_v3.catalog_json(w,target);entity_revision:=br+1;
   END IF;
  END IF;
 ELSIF typ='checklist.reorderWindow' THEN
  IF NOT coalesce(todo_v3.exact(c,ARRAY['type','id','baseRevision','left','right','members']),false) OR jsonb_typeof(c->'members') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid checklist window';END IF;
  IF jsonb_array_length(c->'members') NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'invalid checklist window budget';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');
  SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
  IF NOT FOUND OR r.status='deleted' OR r.revision<>br THEN status:='conflict';reason:='checklist-window-conflict';END IF;
  batch_ids:='{}'::uuid[];par:=NULL;sec:=NULL;
  -- Boundary snapshots are checked against real rows under the workspace lock.
  FOR member IN SELECT value FROM jsonb_array_elements(jsonb_build_array(c->'left',c->'right')) LOOP
   IF member='null'::jsonb THEN CONTINUE;END IF;
   IF NOT coalesce(todo_v3.exact(member,ARRAY['id','baseRevision','sortKey']),false) OR NOT coalesce(todo_v3.valid_rank(member->'sortKey'),false) THEN RAISE EXCEPTION 'invalid checklist boundary';END IF;
   member_id:=todo_v3.wire_id(member->'id');member_rev:=todo_v3.wire_revision(member->'baseRevision');
   IF member_id=target OR member_id=ANY(batch_ids) THEN RAISE EXCEPTION 'duplicate checklist boundary';END IF;
   batch_ids:=array_append(batch_ids,member_id);
   SELECT * INTO ck FROM todo_v3.checklist_items WHERE workspace_id=w AND id=member_id;
   IF NOT FOUND OR ck.task_id<>target OR ck.revision<>member_rev OR ck.sort_key<>member->>'sortKey' THEN status:='conflict';reason:='checklist-window-conflict';END IF;
  END LOOP;
  IF c->'left'<>'null'::jsonb THEN par:=todo_v3.wire_id(c->'left'->'id');END IF;
  IF c->'right'<>'null'::jsonb THEN sec:=todo_v3.wire_id(c->'right'->'id');END IF;
  stage_value:=coalesce(c->'left'->>'sortKey','0000000000000000');
  affected:='{}'::uuid[];
  FOR member IN SELECT value FROM jsonb_array_elements(c->'members') LOOP
   IF NOT coalesce(todo_v3.exact(member,ARRAY['id','baseRevision','sortKey']),false) OR NOT coalesce(todo_v3.valid_rank(member->'sortKey'),false) OR member->>'sortKey'<=stage_value THEN RAISE EXCEPTION 'invalid checklist window rank';END IF;
   stage_value:=member->>'sortKey';member_id:=todo_v3.wire_id(member->'id');member_rev:=todo_v3.wire_revision(member->'baseRevision');
   IF member_id=target OR member_id=ANY(batch_ids) OR member_id=ANY(affected) THEN RAISE EXCEPTION 'duplicate checklist window member';END IF;
   affected:=array_append(affected,member_id);
   SELECT * INTO ck FROM todo_v3.checklist_items WHERE workspace_id=w AND id=member_id;
   IF NOT FOUND OR ck.task_id<>target OR ck.revision<>member_rev THEN status:='conflict';reason:='checklist-window-conflict';END IF;
  END LOOP;
  IF stage_value>=coalesce(c->'right'->>'sortKey','ffffffffffffffff') THEN RAISE EXCEPTION 'invalid checklist window boundary';END IF;
  IF reason IS NULL THEN
   SELECT array_agg(ci.id) INTO batch_ids FROM (SELECT ci.id FROM todo_v3.checklist_items ci WHERE ci.workspace_id=w AND ci.task_id=target AND (par IS NULL OR (ci.sort_key,ci.id)>(c->'left'->>'sortKey',par)) AND (sec IS NULL OR (ci.sort_key,ci.id)<(c->'right'->>'sortKey',sec)) ORDER BY ci.sort_key,ci.id LIMIT 51) ci;
   IF coalesce(cardinality(batch_ids),0)<>cardinality(affected) OR NOT affected<@batch_ids THEN status:='conflict';reason:='checklist-window-conflict';END IF;
  END IF;
  IF reason IS NULL THEN
   WITH desired AS (SELECT (v->>'id')::uuid AS id,v->>'sortKey' AS rank FROM jsonb_array_elements(c->'members') v),
   updated AS (UPDATE todo_v3.checklist_items ci SET sort_key=desired.rank,revision=ci.revision+1 FROM desired WHERE ci.workspace_id=w AND ci.id=desired.id AND ci.sort_key<>desired.rank RETURNING ci.*)
   SELECT jsonb_agg(todo_v3.checklist_json(u) ORDER BY u.id) INTO change FROM updated u;
   entity_revision:=r.revision;
  END IF;
 ELSIF typ='checklist.delete' THEN
  IF NOT coalesce(todo_v3.exact(c,ARRAY['type','id','taskId','baseRevision']),false) THEN RAISE EXCEPTION 'invalid checklist delete';END IF;
  par:=todo_v3.wire_id(c->'taskId');br:=todo_v3.wire_revision(c->'baseRevision');
  SELECT * INTO ck FROM todo_v3.checklist_items WHERE workspace_id=w AND id=target;
  IF NOT FOUND OR ck.task_id<>par THEN status:='rejected';reason:='checklist-not-found';
  ELSIF ck.revision<>br THEN status:='conflict';reason:='revision-conflict';
  ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=par AND todo_v3.tasks.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
  ELSE
   entity_revision:=br+1;
   INSERT INTO todo_v3.child_tombstones(workspace_id,id,kind,revision) VALUES(w,target,'checklist',entity_revision);
   DELETE FROM todo_v3.checklist_items WHERE workspace_id=w AND id=target;
   change:=jsonb_build_object('kind','checklist-tombstone','id',target,'workspaceId',w,'revision',entity_revision::text);
  END IF;
 ELSIF typ IN('checklist.create','checklist.append','checklist.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ IN('checklist.create','checklist.append') THEN ARRAY['type','id','taskId','text','sortKey'] ELSE ARRAY['type','id','baseRevision','text','done','sortKey'] END) OR jsonb_typeof(c->'text') IS DISTINCT FROM 'string' OR char_length(c->>'text') NOT BETWEEN 1 AND 1000 OR c->>'text' !~ '[^[:space:]]' OR NOT coalesce(todo_v3.valid_rank(c->'sortKey'),false) THEN RAISE EXCEPTION 'invalid checklist';END IF;
  IF typ IN('checklist.create','checklist.append') THEN
   par:=(c->>'taskId')::uuid;
   IF par IS NULL OR c->>'taskId' IS DISTINCT FROM par::text THEN RAISE EXCEPTION 'invalid task identity';END IF;
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
   ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=par AND todo_v3.tasks.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
   ELSIF typ='checklist.append' AND EXISTS(SELECT 1 FROM todo_v3.checklist_items ci WHERE ci.workspace_id=w AND ci.task_id=par AND ci.sort_key>=c->>'sortKey') THEN status:='conflict';reason:='checklist-append-conflict';
   ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'checklist'); INSERT INTO todo_v3.checklist_items(workspace_id,id,task_id,text,sort_key) VALUES(w,target,par,c->>'text',c->>'sortKey') RETURNING * INTO ck;change:=todo_v3.checklist_json(ck);entity_revision:=ck.revision;END IF;
  ELSE
   IF jsonb_typeof(c->'done') IS DISTINCT FROM 'boolean' OR jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid checklist edit';END IF;
   br:=(c->>'baseRevision')::bigint;
   SELECT * INTO ck FROM todo_v3.checklist_items WHERE workspace_id=w AND id=target;
   IF NOT FOUND THEN status:='rejected';reason:='checklist-not-found';
   ELSIF ck.revision<>br THEN status:='conflict';reason:='revision-conflict';
   ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=ck.task_id AND todo_v3.tasks.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
   ELSE
    IF (ck.text,ck.done,ck.sort_key) IS DISTINCT FROM (c->>'text',(c->>'done')::boolean,c->>'sortKey') THEN
     UPDATE todo_v3.checklist_items SET text=c->>'text',done=(c->>'done')::boolean,sort_key=c->>'sortKey',revision=revision+1 WHERE workspace_id=w AND id=target RETURNING * INTO ck;change:=todo_v3.checklist_json(ck);
    END IF;
    entity_revision:=ck.revision;
   END IF;
  END IF;
 ELSIF typ IN('reminder.create','reminder.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='reminder.create' THEN ARRAY['type','id','taskId','when'] ELSE ARRAY['type','id','baseRevision','when','enabled'] END) OR NOT coalesce(todo_v3.valid_temporal(c->'when'),false) OR jsonb_typeof(c->'when') IS DISTINCT FROM 'object' OR (c->'when'->>'kind') NOT IN('floating','instant','zoned') THEN RAISE EXCEPTION 'invalid reminder';END IF;
  IF typ='reminder.create' THEN
   par:=(c->>'taskId')::uuid;
   IF par IS NULL OR c->>'taskId' IS DISTINCT FROM par::text THEN RAISE EXCEPTION 'invalid task identity';END IF;
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
   ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=par AND t.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
   ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'reminder');INSERT INTO todo_v3.reminders(workspace_id,id,task_id,when_value) VALUES(w,target,par,c->'when') RETURNING * INTO rem;change:=todo_v3.reminder_json(rem);entity_revision:=rem.revision;END IF;
  ELSE
   IF jsonb_typeof(c->'enabled') IS DISTINCT FROM 'boolean' OR jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid reminder edit';END IF;
   br:=(c->>'baseRevision')::bigint;
   SELECT * INTO rem FROM todo_v3.reminders WHERE workspace_id=w AND id=target;
   IF NOT FOUND THEN status:='rejected';reason:='reminder-not-found';
   ELSIF rem.revision<>br THEN status:='conflict';reason:='revision-conflict';
   ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=rem.task_id AND t.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
   ELSE
    IF (rem.when_value,rem.enabled) IS DISTINCT FROM (c->'when',(c->>'enabled')::boolean) THEN
     UPDATE todo_v3.reminders SET when_value=c->'when',enabled=(c->>'enabled')::boolean,revision=revision+1 WHERE workspace_id=w AND id=target RETURNING * INTO rem;change:=todo_v3.reminder_json(rem);
    END IF;
    entity_revision:=rem.revision;
   END IF;
  END IF;
 ELSIF typ='list.reorder' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','members']) OR jsonb_typeof(c->'members') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'members') NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid reorder';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');
  SELECT * INTO l FROM todo_v3.lists WHERE workspace_id=w AND id=target;
  IF NOT FOUND THEN status:='rejected';reason:='list-not-found';
  ELSIF l.revision<>br THEN status:='conflict';reason:='revision-conflict';END IF;
  batch_ids:='{}';
  FOR member IN SELECT value FROM jsonb_array_elements(c->'members') LOOP
   IF NOT todo_v3.exact(member,ARRAY['id','baseRevision']) THEN RAISE EXCEPTION 'invalid reorder member';END IF;
   member_id:=todo_v3.wire_id(member->'id');member_rev:=todo_v3.wire_revision(member->'baseRevision');
   IF member_id=target OR member_id=ANY(batch_ids) THEN RAISE EXCEPTION 'duplicate reorder member';END IF;
   batch_ids:=array_append(batch_ids,member_id);
   SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=member_id;
   IF reason IS NULL THEN
    IF NOT FOUND OR r.list_id<>target OR r.status='deleted' THEN status:='conflict';reason:='list-membership-conflict';
    ELSIF r.revision<>member_rev THEN status:='conflict';reason:='revision-conflict';END IF;
   END IF;
  END LOOP;
  IF reason IS NULL AND EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.list_id=target AND t.status<>'deleted' AND NOT(t.id=ANY(batch_ids))) THEN status:='conflict';reason:='list-membership-conflict';END IF;
  IF reason IS NULL THEN
   -- Numeric arithmetic is exact, including the unsigned 64-bit rank limit.
   WITH desired AS (
    SELECT x.id, div(18446744073709551615::numeric,(cardinality(batch_ids)+1)::numeric)*x.ord AS rank FROM unnest(batch_ids) WITH ORDINALITY x(id,ord)
   ), ranked AS (
    SELECT id,lpad(to_hex(div(rank,4294967296::numeric)::bigint),8,'0')||lpad(to_hex(mod(rank,4294967296)::bigint),8,'0') AS rank FROM desired
   ), updated AS (
    UPDATE todo_v3.tasks t SET sort_key=k.rank,revision=t.revision+1,updated_at=greatest(now_at,t.updated_at)
    FROM ranked k WHERE t.workspace_id=w AND t.id=k.id AND t.sort_key<>k.rank RETURNING t.*
   )
   SELECT jsonb_agg(todo_v3.task_json(u) ORDER BY u.id) INTO change FROM updated u;
   entity_revision:=l.revision;
  END IF;
 ELSIF typ='task.completeBatch' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','others']) OR jsonb_typeof(c->'others') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'others') NOT BETWEEN 1 AND 99 THEN RAISE EXCEPTION 'invalid batch';END IF;
  batch:=jsonb_build_array(jsonb_build_object('id',target,'baseRevision',c->'baseRevision'))||(c->'others');
  batch_ids:='{}';
  FOR member IN SELECT value FROM jsonb_array_elements(batch) LOOP
   IF NOT todo_v3.exact(member,ARRAY['id','baseRevision']) OR jsonb_typeof(member->'baseRevision') IS DISTINCT FROM 'string' OR member->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid batch member';END IF;
   member_id:=(member->>'id')::uuid;member_rev:=(member->>'baseRevision')::bigint;
   IF member_id IS NULL OR member->>'id' IS DISTINCT FROM member_id::text OR member_id=ANY(batch_ids) THEN RAISE EXCEPTION 'invalid or duplicate batch identity';END IF;
   batch_ids:=array_append(batch_ids,member_id);
   SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=member_id;
   IF NOT FOUND THEN status:='rejected';reason:='task-not-found';
   ELSIF r.revision<>member_rev THEN status:='conflict';reason:='revision-conflict';
   ELSIF r.status<>'pending' THEN status:='conflict';reason:='lifecycle-conflict';
   ELSIF r.occurrence_mode='completion' THEN status:='rejected';reason:='series-advance-required';END IF;
  END LOOP;
  IF reason IS NULL AND EXISTS(SELECT 1 FROM todo_v3.task_dependencies d JOIN todo_v3.tasks t ON t.workspace_id=d.workspace_id AND t.id=d.dependency_id WHERE d.workspace_id=w AND d.task_id=ANY(batch_ids) AND t.status<>'completed' AND NOT(t.id=ANY(batch_ids) AND t.status='pending')) THEN status:='rejected';reason:='dependency-blocked';END IF;
  IF reason IS NULL THEN
   UPDATE todo_v3.tasks SET status='completed',completed_at=greatest(now_at,updated_at),updated_at=greatest(now_at,updated_at),revision=revision+1,lifecycle_rev=revision+1 WHERE workspace_id=w AND id=ANY(batch_ids);
   SELECT jsonb_agg(todo_v3.task_json(t) ORDER BY id) INTO change FROM todo_v3.tasks t WHERE workspace_id=w AND id=ANY(batch_ids);
   SELECT revision INTO entity_revision FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
  END IF;
 ELSIF typ='task.create' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','listId','title','notes','priority'] || CASE WHEN c?'parent' THEN ARRAY['parent'] ELSE '{}'::text[] END || CASE WHEN c?'initial' THEN ARRAY['initial'] ELSE '{}'::text[] END) OR jsonb_typeof(c->'title') IS DISTINCT FROM 'string' OR char_length(c->>'title') NOT BETWEEN 1 AND 1000 OR c->>'title' !~ '[^[:space:]]' OR jsonb_typeof(c->'notes') IS DISTINCT FROM 'string' OR char_length(c->>'notes')>100000 OR jsonb_typeof(c->'priority') IS DISTINCT FROM 'number' OR c->>'priority' NOT IN('0','1','2','3') THEN RAISE EXCEPTION 'invalid task'; END IF;
  p:=c->'initial';
  IF c?'initial' THEN
   IF NOT coalesce(todo_v3.exact(p,ARRAY['durationMinutes','points','startDate']||CASE WHEN p?'sectionId' THEN ARRAY['sectionId'] ELSE '{}'::text[] END||CASE WHEN p?'start' THEN ARRAY['start'] ELSE '{}'::text[] END||CASE WHEN p?'tagIds' THEN ARRAY['tagIds'] ELSE '{}'::text[] END),false) THEN RAISE EXCEPTION 'invalid initial task attributes';END IF;
   PERFORM todo_v3.wire_int(p->'durationMinutes',1,10080);PERFORM todo_v3.wire_int(p->'points',-99999,99999);
   IF p->'startDate'<>'null'::jsonb THEN PERFORM todo_v3.wire_day(p->'startDate');END IF;
   IF p?'start' AND (p->'startDate' IS DISTINCT FROM 'null'::jsonb OR jsonb_typeof(p->'start') IS DISTINCT FROM 'object' OR NOT coalesce(todo_v3.valid_temporal(p->'start'),false)) THEN RAISE EXCEPTION 'invalid initial start';END IF;
  END IF;
  tag_ids:=todo_v3.id_array(coalesce(p->'tagIds','[]'::jsonb));
  parent_list:=(c->>'listId')::uuid;
  IF parent_list IS NULL OR c->>'listId' IS DISTINCT FROM parent_list::text THEN RAISE EXCEPTION 'invalid list identity'; END IF;
  par:=NULL;sec:=CASE WHEN p?'sectionId' AND p->'sectionId'<>'null'::jsonb THEN todo_v3.wire_id(p->'sectionId') ELSE NULL END;
  IF c?'parent' THEN
   IF p?'sectionId' THEN RAISE EXCEPTION 'child inherits parent section';END IF;
   IF NOT coalesce(todo_v3.exact(c->'parent',ARRAY['id','revision']),false) THEN RAISE EXCEPTION 'invalid child parent';END IF;
   par:=todo_v3.wire_id(c->'parent'->'id');member_rev:=todo_v3.wire_revision(c->'parent'->'revision');
   IF par=target THEN RAISE EXCEPTION 'invalid child parent';END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent_list) THEN status:='rejected';reason:='list-not-found';
  ELSIF sec IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.sections WHERE workspace_id=w AND id=sec AND list_id=parent_list) THEN status:='rejected';reason:='section-not-found';
  ELSIF EXISTS(SELECT 1 FROM unnest(tag_ids) x WHERE NOT EXISTS(SELECT 1 FROM todo_v3.tags WHERE workspace_id=w AND id=x)) THEN status:='rejected';reason:='tag-not-found';
  ELSIF par IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.tasks parent_task WHERE parent_task.workspace_id=w AND parent_task.id=par AND parent_task.list_id=parent_list AND parent_task.status='pending' AND parent_task.revision=member_rev) THEN status:='conflict';reason:='parent-conflict';
  ELSE
   IF par IS NOT NULL THEN SELECT parent_task.section_id INTO sec FROM todo_v3.tasks parent_task WHERE parent_task.workspace_id=w AND parent_task.id=par;END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,target,'task');
   INSERT INTO todo_v3.tasks(workspace_id,id,list_id,section_id,parent_id,title,notes,priority,status,created_at,updated_at,duration_minutes,points,start_value) VALUES(w,target,parent_list,sec,par,c->>'title',c->>'notes',(c->>'priority')::smallint,'pending',now_at,now_at,coalesce((p->>'durationMinutes')::int,30),coalesce((p->>'points')::int,0),coalesce(p->'start',CASE WHEN p->>'startDate' IS NULL THEN 'null'::jsonb ELSE jsonb_build_object('kind','date','date',p->>'startDate') END)) RETURNING * INTO r;
   INSERT INTO todo_v3.task_tags SELECT w,target,unnest(tag_ids);change:=todo_v3.task_json(r);
  END IF;
 ELSIF typ IN('task.patch','task.edit','task.undoEdit','task.complete','task.delete','task.restore','task.reopen','task.organize','task.schedule') THEN
  IF jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid base revision'; END IF;
  br:=(c->>'baseRevision')::bigint;
  IF typ='task.patch' THEN
   p:=c->'patch';
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','patch']) OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR p='{}'::jsonb OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN('title','notes','priority','start','deadline','durationMinutes','points','manualProgress','taskPeriod')) THEN RAISE EXCEPTION 'invalid task patch' USING ERRCODE='22023';END IF;
   IF p?'title' THEN PERFORM todo_v3.wire_text(p->'title',1000,true);END IF;
   IF p?'notes' THEN PERFORM todo_v3.wire_text(p->'notes',100000,false);END IF;
   IF p?'priority' THEN PERFORM todo_v3.wire_int(p->'priority',0,3);END IF;
   IF p?'points' THEN PERFORM todo_v3.wire_int(p->'points',-99999,99999);END IF;
   IF p?'manualProgress' AND p->'manualProgress'<>'null'::jsonb THEN PERFORM todo_v3.wire_int(p->'manualProgress',0,100);END IF;
   IF p?'taskPeriod' AND p->'taskPeriod'<>'null'::jsonb AND NOT coalesce(todo_v3.valid_execution_period(p->'taskPeriod'),false) THEN RAISE EXCEPTION 'invalid execution period' USING ERRCODE='22023';END IF;
   IF p?'durationMinutes' THEN PERFORM todo_v3.wire_int(p->'durationMinutes',1,10080);END IF;
   IF (p?'start' AND NOT coalesce(todo_v3.valid_temporal(p->'start'),false)) OR (p?'deadline' AND NOT coalesce(todo_v3.valid_temporal(p->'deadline'),false)) THEN RAISE EXCEPTION 'invalid task patch time' USING ERRCODE='22023';END IF;
  ELSIF typ IN('task.edit','task.undoEdit') THEN
   p:=c->'patch';
   IF NOT todo_v3.exact(c,CASE WHEN typ='task.undoEdit' THEN ARRAY['type','id','baseRevision','patch','originalOperationId'] ELSE ARRAY['type','id','baseRevision','patch'] END) OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR p='{}'::jsonb OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN('title','notes','priority')) OR (p?'title' AND (jsonb_typeof(p->'title') IS DISTINCT FROM 'string' OR char_length(p->>'title') NOT BETWEEN 1 AND 1000 OR p->>'title' !~ '[^[:space:]]')) OR (p?'notes' AND (jsonb_typeof(p->'notes') IS DISTINCT FROM 'string' OR char_length(p->>'notes')>100000)) OR (p?'priority' AND (jsonb_typeof(p->'priority') IS DISTINCT FROM 'number' OR p->>'priority' NOT IN('0','1','2','3'))) THEN RAISE EXCEPTION 'invalid edit'; END IF;
  ELSIF typ='task.schedule' THEN
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','start','deadline','durationMinutes']) OR NOT coalesce(todo_v3.valid_temporal(c->'start'),false) OR NOT coalesce(todo_v3.valid_temporal(c->'deadline'),false) OR jsonb_typeof(c->'durationMinutes') IS DISTINCT FROM 'number' OR c->>'durationMinutes' !~ '^[1-9][0-9]{0,4}$' OR (c->>'durationMinutes')::integer NOT BETWEEN 1 AND 10080 THEN RAISE EXCEPTION 'invalid schedule';END IF;
  ELSIF typ='task.organize' THEN
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','listId','sectionId','parentId','tagIds','dependsOn','sortKey']) OR NOT coalesce(todo_v3.valid_rank(c->'sortKey'),false) THEN RAISE EXCEPTION 'invalid task organization';END IF;
   parent_list:=(c->>'listId')::uuid;sec:=(c->>'sectionId')::uuid;par:=(c->>'parentId')::uuid;
   IF parent_list IS NULL OR c->>'listId' IS DISTINCT FROM parent_list::text OR (sec IS NOT NULL AND c->>'sectionId' IS DISTINCT FROM sec::text) OR (par IS NOT NULL AND c->>'parentId' IS DISTINCT FROM par::text) THEN RAISE EXCEPTION 'invalid organization identity';END IF;
   tag_ids:=todo_v3.id_array(c->'tagIds');dependency_ids:=todo_v3.id_array(c->'dependsOn');
  ELSIF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision']) THEN RAISE EXCEPTION 'invalid lifecycle'; END IF;
  IF typ='task.undoEdit' THEN
   SELECT * INTO undo_row FROM todo_v3.receipts WHERE workspace_id=w AND operation_id=todo_v3.wire_id(c->'originalOperationId');
   IF NOT FOUND OR undo_row.device_id<>d OR undo_row.generation<>g OR undo_row.request->'command'->>'type' IS DISTINCT FROM 'task.edit' OR undo_row.request->'command'->>'id' IS DISTINCT FROM target::text OR undo_row.receipt->>'status' IS DISTINCT FROM 'accepted' OR undo_row.receipt->>'entityRevision' IS DISTINCT FROM br::text OR undo_row.undo_patch IS NULL OR undo_row.undo_patch IS DISTINCT FROM p THEN status:='conflict';reason:='undo-evidence-conflict';END IF;
  END IF;
  SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
  IF reason IS NOT NULL THEN NULL;
  ELSIF NOT FOUND THEN status:='rejected';reason:='task-not-found';
  ELSIF r.occurrence_mode='completion' AND typ IN('task.complete','task.reopen') THEN status:='rejected';reason:='series-advance-required';
  ELSIF br>r.revision OR (r.revision<>br AND typ<>'task.edit') THEN status:='conflict';reason:='revision-conflict';
  ELSIF typ='task.edit' AND r.revision>br AND r.lifecycle_rev>br THEN status:='conflict';reason:='lifecycle-conflict';
  ELSIF typ='task.edit' AND r.revision>br AND ((p?'title' AND r.title_rev>br) OR (p?'notes' AND r.notes_rev>br) OR (p?'priority' AND r.priority_rev>br)) THEN status:='conflict';reason:='field-conflict';
  ELSIF (typ IN('task.patch','task.edit','task.undoEdit','task.organize','task.schedule') AND r.status='deleted') OR (typ='task.complete' AND r.status='deleted') OR (typ='task.restore' AND r.status<>'deleted') OR (typ='task.reopen' AND r.status='deleted') THEN status:='conflict';reason:='lifecycle-conflict';
  ELSIF r.plan->'locked'='true'::jsonb AND ((typ='task.patch' AND p?'start' AND p->'start' IS DISTINCT FROM r.start_value) OR (typ='task.schedule' AND c->'start' IS DISTINCT FROM r.start_value)) THEN status:='conflict';reason:='plan-locked';
  ELSIF typ='task.patch' AND (p?'manualProgress' OR p?'taskPeriod') AND r.status<>'pending' THEN status:='conflict';reason:='lifecycle-conflict';
  ELSE
   now_at:=greatest(now_at,r.updated_at);
   IF typ='task.patch' THEN
    -- Strict revision CAS for every included attribute. A single UPDATE,
    -- one revision and one commit; JSON null explicitly clears a time.
    IF (coalesce(p->>'title',r.title),coalesce(p->>'notes',r.notes),coalesce((p->>'priority')::smallint,r.priority),coalesce(p->'start',r.start_value),coalesce(p->'deadline',r.deadline_value),coalesce((p->>'durationMinutes')::integer,r.duration_minutes),coalesce((p->>'points')::integer,r.points),CASE WHEN p?'manualProgress' THEN (p->>'manualProgress')::integer ELSE r.manual_progress END,CASE WHEN p?'taskPeriod' THEN nullif(p->'taskPeriod','null'::jsonb) ELSE r.task_period END) IS DISTINCT FROM (r.title,r.notes,r.priority,r.start_value,r.deadline_value,r.duration_minutes,r.points,r.manual_progress,r.task_period) THEN
     UPDATE todo_v3.tasks SET
      title_rev=CASE WHEN p?'title' AND p->>'title' IS DISTINCT FROM r.title THEN revision+1 ELSE title_rev END,
      notes_rev=CASE WHEN p?'notes' AND p->>'notes' IS DISTINCT FROM r.notes THEN revision+1 ELSE notes_rev END,
      priority_rev=CASE WHEN p?'priority' AND (p->>'priority')::smallint IS DISTINCT FROM r.priority THEN revision+1 ELSE priority_rev END,
      title=coalesce(p->>'title',r.title),notes=coalesce(p->>'notes',r.notes),priority=coalesce((p->>'priority')::smallint,r.priority),
      start_value=coalesce(p->'start',r.start_value),deadline_value=coalesce(p->'deadline',r.deadline_value),duration_minutes=coalesce((p->>'durationMinutes')::integer,r.duration_minutes),points=coalesce((p->>'points')::integer,r.points),
      manual_progress=CASE WHEN p?'manualProgress' THEN (p->>'manualProgress')::integer ELSE r.manual_progress END,
      task_period=CASE WHEN p?'taskPeriod' THEN nullif(p->'taskPeriod','null'::jsonb) ELSE r.task_period END,
      revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
    END IF;
   ELSIF typ IN('task.edit','task.undoEdit') THEN
    IF (coalesce(p->>'title',r.title),coalesce(p->>'notes',r.notes),coalesce((p->>'priority')::smallint,r.priority)) IS DISTINCT FROM (r.title,r.notes,r.priority) THEN
     IF typ='task.edit' THEN
      undo_patch:=(CASE WHEN p?'title' AND p->>'title' IS DISTINCT FROM r.title THEN jsonb_build_object('title',r.title) ELSE '{}'::jsonb END)||
       (CASE WHEN p?'notes' AND p->>'notes' IS DISTINCT FROM r.notes THEN jsonb_build_object('notes',r.notes) ELSE '{}'::jsonb END)||
       (CASE WHEN p?'priority' AND (p->>'priority')::smallint IS DISTINCT FROM r.priority THEN jsonb_build_object('priority',r.priority) ELSE '{}'::jsonb END);
     END IF;
     UPDATE todo_v3.tasks SET title_rev=CASE WHEN p?'title' AND p->>'title' IS DISTINCT FROM r.title THEN revision+1 ELSE title_rev END,notes_rev=CASE WHEN p?'notes' AND p->>'notes' IS DISTINCT FROM r.notes THEN revision+1 ELSE notes_rev END,priority_rev=CASE WHEN p?'priority' AND (p->>'priority')::smallint IS DISTINCT FROM r.priority THEN revision+1 ELSE priority_rev END,title=coalesce(p->>'title',r.title),notes=coalesce(p->>'notes',r.notes),priority=coalesce((p->>'priority')::smallint,r.priority),revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
    END IF;
   ELSIF typ='task.schedule' THEN
    IF (r.start_value,r.deadline_value,r.duration_minutes) IS DISTINCT FROM (c->'start',c->'deadline',(c->>'durationMinutes')::integer) THEN
     UPDATE todo_v3.tasks SET start_value=c->'start',deadline_value=c->'deadline',duration_minutes=(c->>'durationMinutes')::integer,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
    END IF;
   ELSIF typ='task.organize' THEN
    IF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent_list) THEN status:='rejected';reason:='list-not-found';
    ELSIF sec IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.sections WHERE workspace_id=w AND id=sec AND list_id=parent_list) THEN status:='rejected';reason:='section-not-found';
    ELSIF EXISTS(SELECT 1 FROM unnest(tag_ids) x WHERE NOT EXISTS(SELECT 1 FROM todo_v3.tags WHERE workspace_id=w AND id=x)) THEN status:='rejected';reason:='tag-not-found';
    ELSIF EXISTS(SELECT 1 FROM unnest(dependency_ids||CASE WHEN par IS NULL THEN '{}'::uuid[] ELSE ARRAY[par] END) x WHERE NOT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=x AND t.status<>'deleted')) THEN status:='rejected';reason:='task-link-not-active';
    ELSIF EXISTS(WITH RECURSIVE reachable(id) AS (
      SELECT unnest(dependency_ids||CASE WHEN par IS NULL THEN '{}'::uuid[] ELSE ARRAY[par] END)
      UNION SELECT x.id FROM reachable z CROSS JOIN LATERAL(
       SELECT t.parent_id id FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=z.id AND t.parent_id IS NOT NULL
       UNION SELECT d.dependency_id FROM todo_v3.task_dependencies d WHERE d.workspace_id=w AND d.task_id=z.id
      ) x
     ) SELECT 1 FROM reachable WHERE id=target) THEN status:='rejected';reason:='relationship-cycle';
    ELSE
     IF (r.list_id,r.section_id,r.parent_id,r.sort_key) IS DISTINCT FROM (parent_list,sec,par,c->>'sortKey') OR tag_ids IS DISTINCT FROM ARRAY(SELECT tag_id FROM todo_v3.task_tags WHERE workspace_id=w AND task_id=target ORDER BY tag_id) OR dependency_ids IS DISTINCT FROM ARRAY(SELECT dependency_id FROM todo_v3.task_dependencies WHERE workspace_id=w AND task_id=target ORDER BY dependency_id) THEN
      UPDATE todo_v3.tasks SET list_id=parent_list,section_id=sec,parent_id=par,sort_key=c->>'sortKey',custom_stage_id=CASE WHEN list_id<>parent_list THEN NULL ELSE custom_stage_id END,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;
      DELETE FROM todo_v3.task_tags WHERE workspace_id=w AND task_id=target AND NOT(tag_id=ANY(tag_ids)); INSERT INTO todo_v3.task_tags SELECT w,target,unnest(tag_ids) ON CONFLICT DO NOTHING;
      DELETE FROM todo_v3.task_dependencies WHERE workspace_id=w AND task_id=target AND NOT(dependency_id=ANY(dependency_ids)); INSERT INTO todo_v3.task_dependencies SELECT w,target,unnest(dependency_ids) ON CONFLICT DO NOTHING;
      change:=todo_v3.task_json(r);
     END IF;
    END IF;
   ELSIF typ='task.complete' AND r.status='pending' THEN
    IF EXISTS(SELECT 1 FROM todo_v3.task_dependencies d JOIN todo_v3.tasks t ON t.workspace_id=d.workspace_id AND t.id=d.dependency_id WHERE d.workspace_id=w AND d.task_id=target AND t.status<>'completed') THEN status:='rejected';reason:='dependency-blocked';
    ELSE UPDATE todo_v3.tasks SET status='completed',completed_at=now_at,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);END IF;
   ELSIF typ='task.reopen' AND r.status='completed' THEN
    UPDATE todo_v3.tasks SET status='pending',completed_at=NULL,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
   ELSIF typ='task.delete' AND r.status<>'deleted' THEN
    UPDATE todo_v3.tasks SET status='deleted',deleted_at=now_at,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
   ELSIF typ='task.restore' THEN
    UPDATE todo_v3.tasks SET status=CASE WHEN completed_at IS NULL THEN 'pending' ELSE 'completed' END,deleted_at=NULL,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
   END IF;
  END IF;
 ELSE RAISE EXCEPTION 'unsupported command' USING ERRCODE='22023';
 END IF;
 IF change IS NOT NULL AND NOT internal_member THEN
  h:=h+1; UPDATE todo_v3.workspaces SET head=h WHERE id=w;
  INSERT INTO todo_v3.commits VALUES(w,h,CASE WHEN jsonb_typeof(change)='array' THEN change ELSE jsonb_build_array(change) END);
 END IF;
 IF status='accepted' THEN
  IF entity_revision IS NULL THEN IF typ='list.create' THEN entity_revision:=l.revision;ELSE entity_revision:=r.revision;END IF;END IF;
 END IF;
 result:=jsonb_build_object('workspaceId',w,'deviceId',d,'generation',g::text,'operationId',o,'status',status,'cursor',h::text,'reason',reason,'entityRevision',entity_revision::text);
 IF internal_member THEN RETURN result||jsonb_build_object('change',change);END IF;
 INSERT INTO todo_v3.receipts VALUES(w,o,d,g,op,result,undo_patch);
 RETURN result;
END $$;
REVOKE EXECUTE ON FUNCTION todo_v3.focus_stage_target(jsonb,jsonb),todo_v3.valid_focus_stage(jsonb,jsonb,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION todo_v3.focus_stage_target(jsonb,jsonb),todo_v3.valid_focus_stage(jsonb,jsonb,integer) TO todo_v3_backend;
COMMIT;
