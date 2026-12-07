-- Pending epoch2 component; do not execute separately.
BEGIN;
-- Do not execute this component as an independent migration.
DO $$ BEGIN
 IF current_setting('todo_v3.upgrade_epoch',true) IS DISTINCT FROM '2'
 OR has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'use the fenced epoch2 upgrade bundle';END IF;
END $$;


CREATE OR REPLACE FUNCTION todo_v3.valid_focus_queue_plan(q jsonb,rounds integer) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE m jsonb; session_id uuid; member_id uuid; ids uuid[]:='{}'; variable boolean; split_plan boolean; previous_id uuid; prior_versions jsonb:='{}';
BEGIN
 IF NOT coalesce(todo_v3.exact(q,ARRAY['sessionId','members']||CASE WHEN q?'split' THEN ARRAY['split'] ELSE '{}'::text[] END),false) OR jsonb_typeof(q->'members') IS DISTINCT FROM 'array' OR rounds NOT BETWEEN 2 AND 20 OR jsonb_array_length(q->'members')<>rounds THEN RETURN false;END IF;
 IF q?'split' AND q->'split' IS DISTINCT FROM 'true'::jsonb THEN RETURN false;END IF;split_plan:=coalesce(q->'split'='true'::jsonb,false);
 session_id:=todo_v3.wire_id(q->'sessionId');
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(q->'members') e WHERE e?'minutes') INTO variable;
 IF split_plan AND NOT variable THEN RETURN false;END IF;
 FOR m IN SELECT value FROM jsonb_array_elements(q->'members') LOOP
  IF NOT coalesce(todo_v3.exact(m,ARRAY['taskId','revision']||CASE WHEN variable THEN ARRAY['minutes'] ELSE '{}'::text[] END),false) THEN RETURN false;END IF;
  IF variable THEN PERFORM todo_v3.wire_int(m->'minutes',1,180);END IF;
  member_id:=todo_v3.wire_id(m->'taskId');PERFORM todo_v3.wire_revision(m->'revision');
  IF member_id=session_id OR (member_id=ANY(ids) AND (NOT split_plan OR previous_id IS DISTINCT FROM member_id OR prior_versions->>member_id::text IS DISTINCT FROM m->>'revision')) THEN RETURN false;END IF;
  IF NOT member_id=ANY(ids) THEN ids:=array_append(ids,member_id);prior_versions:=prior_versions||jsonb_build_object(member_id::text,m->>'revision');END IF;previous_id:=member_id;
 END LOOP;RETURN cardinality(ids)>=2;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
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
   IF queue_body->'split'='true'::jsonb AND EXISTS(
    SELECT 1 FROM (SELECT (e->>'taskId')::uuid AS task_id,sum((e->>'minutes')::int) AS total FROM jsonb_array_elements(queue_body->'members') e GROUP BY (e->>'taskId')::uuid) planned
    JOIN todo_v3.tasks queue_task ON queue_task.workspace_id=w AND queue_task.id=planned.task_id WHERE planned.total>queue_task.duration_minutes
   ) THEN RETURN todo_v3.life_result('rejected','focus-queue-budget-exceeded',NULL,NULL);END IF;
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
COMMIT;
