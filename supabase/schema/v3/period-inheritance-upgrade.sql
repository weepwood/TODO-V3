-- Pending epoch2 component; do not execute separately.
BEGIN;
-- Do not execute this component as an independent migration.
DO $$ BEGIN
 IF current_setting('todo_v3.upgrade_epoch',true) IS DISTINCT FROM '2'
 OR has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'use the fenced epoch2 upgrade bundle';END IF;
END $$;

ALTER TABLE todo_v3.series ADD COLUMN period_days integer CHECK(period_days BETWEEN 1 AND 3660);
ALTER TABLE todo_v3.templates ADD COLUMN period_days integer CHECK(period_days BETWEEN 1 AND 3660);
CREATE FUNCTION todo_v3.inherited_period(days integer,anchor date) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN days BETWEEN 1 AND 3660 AND anchor>=DATE '1900-01-01' AND anchor+days-1<=DATE '9998-12-31' THEN jsonb_build_object('start',anchor,'end',anchor+days-1) ELSE NULL END
$$;
CREATE OR REPLACE FUNCTION todo_v3.life_json(w uuid,target uuid) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT body FROM (
 SELECT id,jsonb_build_object('kind','habit','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name,'mode',mode,'target',h.target,'unit',unit,'archived',archived) body FROM todo_v3.habits h WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','checkin','workspaceId',workspace_id,'id',id,'revision',revision::text,'habitId',habit_id,'day',day,'amount',amount) FROM todo_v3.checkins WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','focus','workspaceId',workspace_id,'id',id,'revision',revision::text,'taskId',task_id,'ownerDeviceId',owner_device_id,'startedAt',todo_v3.iso(started_at),'endedAt',todo_v3.iso(ended_at),'status',status) FROM todo_v3.focus_sessions WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','series','workspaceId',workspace_id,'id',id,'revision',revision::text,'listId',list_id,'frequency',frequency,'interval',interval_days,'startsOn',starts_on,'endsOn',ends_on,'title',title,'notes',notes,'priority',priority,'archived',archived)||CASE WHEN rule_options IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('options',rule_options) END||CASE WHEN period_days IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('periodDays',period_days) END FROM todo_v3.series WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','reward','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name,'cost',cost,'archived',archived) FROM todo_v3.rewards WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','redemption','workspaceId',workspace_id,'id',id,'revision',revision::text,'rewardId',reward_id,'name',name,'cost',cost,'createdAt',todo_v3.iso(created_at),'refundedAt',todo_v3.iso(refunded_at)) FROM todo_v3.redemptions WHERE workspace_id=w
 ) x WHERE x.id=target
$$;
CREATE OR REPLACE FUNCTION todo_v3.life_apply(w uuid,d uuid,c jsonb,now_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE typ text:=c->>'type'; command_id uuid:=todo_v3.wire_id(c->'id'); br bigint; rev bigint; parent uuid; day_value date;
 name_value text; mode_value text; amount_value integer; unit_value text; flag boolean; body jsonb; old jsonb;
 focus_start timestamptz; focus_end timestamptz; opts jsonb; period_value integer; period_body jsonb; freq text; interval_value integer; first_day date; last_day date; title_value text; notes_value text; priority_value integer;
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
   rev:=h.revision;
   IF (h.name,h.target,h.archived) IS DISTINCT FROM (name_value,amount_value,flag) THEN
    UPDATE todo_v3.habits SET name=name_value,target=amount_value,archived=flag,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
   END IF;
  END IF;
 ELSIF typ IN('habit.checkin','habit.correct') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='habit.checkin' THEN ARRAY['type','id','habitId','day','amount'] ELSE ARRAY['type','id','baseRevision','amount'] END) THEN RAISE EXCEPTION 'invalid checkin';END IF;
  amount_value:=todo_v3.wire_int(c->'amount',0,1000000000);
  IF typ='habit.checkin' THEN
   parent:=todo_v3.wire_id(c->'habitId');day_value:=todo_v3.wire_day(c->'day');
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) OR EXISTS(SELECT 1 FROM todo_v3.checkins WHERE workspace_id=w AND habit_id=parent AND day=day_value) THEN RETURN todo_v3.life_result('conflict','checkin-exists',NULL,NULL);END IF;
   SELECT * INTO h FROM todo_v3.habits WHERE workspace_id=w AND id=parent;
   IF NOT FOUND OR h.archived THEN RETURN todo_v3.life_result('rejected','habit-not-active',NULL,NULL);END IF;
   IF h.mode='binary' AND amount_value>1 THEN RETURN todo_v3.life_result('rejected','binary-amount',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'checkin');
   INSERT INTO todo_v3.checkins(workspace_id,id,habit_id,mode,day,amount) VALUES(w,command_id,parent,h.mode,day_value,amount_value) RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');SELECT * INTO ck FROM todo_v3.checkins WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','checkin-not-found',NULL,NULL);END IF;
   IF ck.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   IF ck.mode='binary' AND amount_value>1 THEN RETURN todo_v3.life_result('rejected','binary-amount',NULL,NULL);END IF;
   rev:=ck.revision;
   IF ck.amount<>amount_value THEN UPDATE todo_v3.checkins SET amount=amount_value,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);END IF;
  END IF;
 ELSIF typ='focus.start' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','taskId','startedAt']) THEN RAISE EXCEPTION 'invalid focus start';END IF;
  parent:=CASE WHEN c->'taskId'='null'::jsonb THEN NULL ELSE todo_v3.wire_id(c->'taskId') END;focus_start:=todo_v3.wire_instant(c->'startedAt');
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.focus_sessions WHERE workspace_id=w AND status='running') THEN RETURN todo_v3.life_result('conflict','timer-already-running',NULL,NULL);END IF;
  IF parent IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=parent AND status<>'deleted') THEN RETURN todo_v3.life_result('rejected','task-not-active',NULL,NULL);END IF;
  INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'focus');
  INSERT INTO todo_v3.focus_sessions(workspace_id,id,task_id,owner_device_id,started_at,status) VALUES(w,command_id,parent,d,focus_start,'running') RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
 ELSIF typ IN('focus.finish','focus.cancel','focus.takeover') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='focus.takeover' THEN ARRAY['type','id','baseRevision'] ELSE ARRAY['type','id','baseRevision','endedAt'] END) THEN RAISE EXCEPTION 'invalid focus command';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');SELECT * INTO f FROM todo_v3.focus_sessions WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','focus-not-found',NULL,NULL);END IF;
  IF f.revision<>br OR f.status<>'running' THEN RETURN todo_v3.life_result('conflict','timer-conflict',NULL,NULL);END IF;
  rev:=f.revision;
  IF typ='focus.takeover' THEN
   IF f.owner_device_id<>d THEN UPDATE todo_v3.focus_sessions SET owner_device_id=d,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);END IF;
  ELSE
   focus_end:=todo_v3.wire_instant(c->'endedAt');
   IF f.owner_device_id<>d THEN RETURN todo_v3.life_result('conflict','timer-owner-conflict',NULL,NULL);END IF;
   IF focus_end<f.started_at OR typ='focus.finish' AND focus_end-f.started_at NOT BETWEEN INTERVAL '1 minute' AND INTERVAL '24 hours' THEN RETURN todo_v3.life_result('rejected','invalid-focus-duration',NULL,NULL);END IF;
   UPDATE todo_v3.focus_sessions SET ended_at=focus_end,status=CASE WHEN typ='focus.finish' THEN 'finished' ELSE 'cancelled' END,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.life_json(w,command_id);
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
CREATE OR REPLACE FUNCTION todo_v3.extension_json(w uuid,target uuid) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT body FROM (
 SELECT id,jsonb_build_object('kind','calendar','id',id,'workspaceId',workspace_id,'revision',revision::text,'title',title,'start',start_value,'end',end_value,'archived',archived) body FROM todo_v3.calendar_events WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','template','id',id,'workspaceId',workspace_id,'revision',revision::text,'name',name,'listId',list_id,'title',title,'notes',notes,'priority',priority,'durationMinutes',duration_minutes,'points',points,'archived',archived)||CASE WHEN period_days IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('periodDays',period_days) END FROM todo_v3.templates WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','field','id',id,'workspaceId',workspace_id,'revision',revision::text,'listId',list_id,'name',name,'fieldType',field_type,'options',options,'archived',archived) FROM todo_v3.field_definitions WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','field-value','id',id,'workspaceId',workspace_id,'revision',revision::text,'taskId',task_id,'fieldId',field_id,'value',value) FROM todo_v3.field_values WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','smart-list','id',id,'workspaceId',workspace_id,'revision',revision::text,'name',name,'archived',archived,'filter',jsonb_build_object('view',view_name,'text',search_text,'priority',priority,'listId',list_id,'tagId',tag_id)) FROM todo_v3.smart_lists WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','attachment','id',id,'workspaceId',workspace_id,'revision',revision::text,'taskId',task_id,'name',name,'size',size_bytes,'sha256',sha256,'archived',archived) FROM todo_v3.attachment_manifests WHERE workspace_id=w
 ) x WHERE x.id=target
$$;
CREATE OR REPLACE FUNCTION todo_v3.extension_apply(w uuid,c jsonb,now_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE typ text:=c->>'type'; command_id uuid:=todo_v3.wire_id(c->'id'); br bigint; rev bigint; parent uuid; field_id_value uuid;
 title_value text; name_value text; notes_value text; field_type_value text; hash_value text; priority_value integer; duration_value integer; points_value integer; size_value integer;
 a jsonb; b jsonb; opts jsonb; value_body jsonb; flag boolean; body jsonb; period_value integer; period_body jsonb; anchor_day date;
 smart todo_v3.smart_lists%ROWTYPE; view_value text; tag_value uuid; cal todo_v3.calendar_events%ROWTYPE; tpl todo_v3.templates%ROWTYPE; fld todo_v3.field_definitions%ROWTYPE; val todo_v3.field_values%ROWTYPE; att todo_v3.attachment_manifests%ROWTYPE; task todo_v3.tasks%ROWTYPE;
BEGIN
 IF typ IN('smart-list.create','smart-list.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='smart-list.create' THEN ARRAY['type','id','name','filter'] ELSE ARRAY['type','id','name','filter','baseRevision','archived'] END) THEN RAISE EXCEPTION 'invalid smart list' USING ERRCODE='22023';END IF;
  a:=c->'filter';
  IF NOT todo_v3.exact(a,ARRAY['view','text','priority','listId','tagId']) OR jsonb_typeof(a->'view') IS DISTINCT FROM 'string' OR a->>'view' NOT IN('all','today','upcoming','overdue','someday','completed','recurring') THEN RAISE EXCEPTION 'invalid smart filter' USING ERRCODE='22023';END IF;
  view_value:=a->>'view';name_value:=todo_v3.wire_text(c->'name',200,true);notes_value:=todo_v3.wire_text(a->'text',200,false);
  priority_value:=CASE WHEN a->'priority'='null'::jsonb THEN NULL ELSE todo_v3.wire_int(a->'priority',0,3) END;
  parent:=CASE WHEN a->'listId'='null'::jsonb THEN NULL ELSE todo_v3.wire_id(a->'listId') END;
  tag_value:=CASE WHEN a->'tagId'='null'::jsonb THEN NULL ELSE todo_v3.wire_id(a->'tagId') END;
  IF parent IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent) THEN RETURN todo_v3.life_result('rejected','list-not-found',NULL,NULL);END IF;
  IF tag_value IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.tags WHERE workspace_id=w AND id=tag_value) THEN RETURN todo_v3.life_result('rejected','tag-not-found',NULL,NULL);END IF;
  IF typ='smart-list.create' THEN
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'smart-list');
   INSERT INTO todo_v3.smart_lists(workspace_id,id,name,view_name,search_text,priority,list_id,tag_id) VALUES(w,command_id,name_value,view_value,notes_value,priority_value,parent,tag_value) RETURNING revision INTO rev;
   body:=todo_v3.extension_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');IF jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archive' USING ERRCODE='22023';END IF;flag:=(c->>'archived')::boolean;
   SELECT * INTO smart FROM todo_v3.smart_lists WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','smart-list-not-found',NULL,NULL);END IF;
   IF smart.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   rev:=smart.revision;
   IF (smart.name,smart.view_name,smart.search_text,smart.priority,smart.list_id,smart.tag_id,smart.archived) IS DISTINCT FROM (name_value,view_value,notes_value,priority_value,parent,tag_value,flag) THEN
    UPDATE todo_v3.smart_lists SET name=name_value,view_name=view_value,search_text=notes_value,priority=priority_value,list_id=parent,tag_id=tag_value,archived=flag,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;
    body:=todo_v3.extension_json(w,command_id);
   END IF;
  END IF;
 ELSIF typ IN('calendar.create','calendar.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='calendar.create' THEN ARRAY['type','id','title','start','end'] ELSE ARRAY['type','id','title','start','end','baseRevision','archived'] END) THEN RAISE EXCEPTION 'invalid calendar';END IF;
  title_value:=todo_v3.wire_text(c->'title',1000,true);a:=c->'start';b:=c->'end';
  IF NOT coalesce(todo_v3.calendar_range(a,b),false) THEN RAISE EXCEPTION 'invalid calendar range';END IF;
  IF typ='calendar.create' THEN
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'calendar');
   INSERT INTO todo_v3.calendar_events(workspace_id,id,title,start_value,end_value) VALUES(w,command_id,title_value,a,b) RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');IF jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archive';END IF;flag:=(c->>'archived')::boolean;
   SELECT * INTO cal FROM todo_v3.calendar_events WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','calendar-not-found',NULL,NULL);END IF;
   IF cal.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   rev:=cal.revision;
   IF (cal.title,cal.start_value,cal.end_value,cal.archived) IS DISTINCT FROM (title_value,a,b,flag) THEN UPDATE todo_v3.calendar_events SET title=title_value,start_value=a,end_value=b,archived=flag,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);END IF;
  END IF;
 ELSIF typ IN('template.create','template.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='template.create' THEN ARRAY['type','id','name','listId','title','notes','priority','durationMinutes','points'] ELSE ARRAY['type','id','name','listId','title','notes','priority','durationMinutes','points','baseRevision','archived'] END || CASE WHEN c?'periodDays' THEN ARRAY['periodDays'] ELSE '{}'::text[] END) THEN RAISE EXCEPTION 'invalid template';END IF;
  parent:=todo_v3.wire_id(c->'listId');name_value:=todo_v3.wire_text(c->'name',200,true);title_value:=todo_v3.wire_text(c->'title',1000,true);notes_value:=todo_v3.wire_text(c->'notes',100000,false);
  priority_value:=todo_v3.wire_int(c->'priority',0,3);duration_value:=todo_v3.wire_int(c->'durationMinutes',1,10080);points_value:=todo_v3.wire_int(c->'points',-99999,99999);
  period_value:=CASE WHEN c?'periodDays' AND c->'periodDays'<>'null'::jsonb THEN todo_v3.wire_int(c->'periodDays',1,3660) ELSE NULL END;
  IF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent) THEN RETURN todo_v3.life_result('rejected','list-not-found',NULL,NULL);END IF;
  IF typ='template.create' THEN
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'template');
   INSERT INTO todo_v3.templates(workspace_id,id,list_id,name,title,notes,priority,duration_minutes,points,period_days) VALUES(w,command_id,parent,name_value,title_value,notes_value,priority_value,duration_value,points_value,period_value) RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');IF jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archive';END IF;flag:=(c->>'archived')::boolean;
   SELECT * INTO tpl FROM todo_v3.templates WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','template-not-found',NULL,NULL);END IF;
   IF tpl.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   rev:=tpl.revision;IF NOT c?'periodDays' THEN period_value:=tpl.period_days;END IF;
   IF (tpl.list_id,tpl.name,tpl.title,tpl.notes,tpl.priority,tpl.duration_minutes,tpl.points,tpl.archived,tpl.period_days) IS DISTINCT FROM (parent,name_value,title_value,notes_value,priority_value,duration_value,points_value,flag,period_value) THEN UPDATE todo_v3.templates SET list_id=parent,name=name_value,title=title_value,notes=notes_value,priority=priority_value,duration_minutes=duration_value,points=points_value,archived=flag,period_days=period_value,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);END IF;
  END IF;
 ELSIF typ='template.instantiate' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','templateId','templateRevision']||CASE WHEN c?'anchorDay' THEN ARRAY['anchorDay'] ELSE '{}'::text[] END) THEN RAISE EXCEPTION 'invalid template instance';END IF;
  parent:=todo_v3.wire_id(c->'templateId');br:=todo_v3.wire_revision(c->'templateRevision');anchor_day:=CASE WHEN c?'anchorDay' THEN todo_v3.wire_day(c->'anchorDay') ELSE NULL END;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
  SELECT * INTO tpl FROM todo_v3.templates WHERE workspace_id=w AND id=parent;
  IF NOT FOUND OR tpl.archived THEN RETURN todo_v3.life_result('rejected','template-not-active',NULL,NULL);END IF;
  IF tpl.revision<>br THEN RETURN todo_v3.life_result('conflict','template-revision-conflict',NULL,NULL);END IF;
  period_body:=todo_v3.inherited_period(tpl.period_days,anchor_day);IF tpl.period_days IS NOT NULL AND period_body IS NULL THEN RETURN todo_v3.life_result('rejected',CASE WHEN anchor_day IS NULL THEN 'period-anchor-required' ELSE 'period-out-of-range' END,NULL,NULL);END IF;
  INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'task');
  INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,duration_minutes,points,status,created_at,updated_at,task_period) VALUES(w,command_id,tpl.list_id,tpl.title,tpl.notes,tpl.priority,tpl.duration_minutes,tpl.points,'pending',now_at,now_at,period_body) RETURNING * INTO task;
  rev:=task.revision;body:=todo_v3.task_json(task);
 ELSIF typ IN('field.create','field.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='field.create' THEN ARRAY['type','id','listId','name','fieldType','options'] ELSE ARRAY['type','id','name','options','baseRevision','archived'] END) THEN RAISE EXCEPTION 'invalid field';END IF;
  name_value:=todo_v3.wire_text(c->'name',40,true);opts:=c->'options';IF NOT todo_v3.valid_options(opts) THEN RAISE EXCEPTION 'invalid options';END IF;
  IF typ='field.create' THEN
   parent:=todo_v3.wire_id(c->'listId');field_type_value:=todo_v3.wire_text(c->'fieldType',7,true);
   IF field_type_value NOT IN('text','number','date','boolean','select','multi','url') OR (field_type_value IN('select','multi')) IS DISTINCT FROM (jsonb_array_length(opts)>0) THEN RAISE EXCEPTION 'invalid field type';END IF;
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
   IF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent) THEN RETURN todo_v3.life_result('rejected','list-not-found',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'field');
   INSERT INTO todo_v3.field_definitions(workspace_id,id,list_id,name,field_type,options) VALUES(w,command_id,parent,name_value,field_type_value,opts) RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');IF jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archive';END IF;flag:=(c->>'archived')::boolean;
   SELECT * INTO fld FROM todo_v3.field_definitions WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','field-not-found',NULL,NULL);END IF;
   IF fld.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   IF NOT(opts @> fld.options) OR fld.field_type NOT IN('select','multi') AND opts<>'[]'::jsonb THEN RETURN todo_v3.life_result('rejected','field-options-immutable',NULL,NULL);END IF;
   rev:=fld.revision;
   IF (fld.name,fld.options,fld.archived) IS DISTINCT FROM (name_value,opts,flag) THEN UPDATE todo_v3.field_definitions SET name=name_value,options=opts,archived=flag,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);END IF;
  END IF;
 ELSIF typ IN('field-value.create','field-value.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='field-value.create' THEN ARRAY['type','id','taskId','fieldId','fieldRevision','value'] ELSE ARRAY['type','id','baseRevision','fieldRevision','value'] END) THEN RAISE EXCEPTION 'invalid field value';END IF;
  br:=todo_v3.wire_revision(c->'fieldRevision');value_body:=c->'value';
  IF typ='field-value.create' THEN
   parent:=todo_v3.wire_id(c->'taskId');field_id_value:=todo_v3.wire_id(c->'fieldId');
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) OR EXISTS(SELECT 1 FROM todo_v3.field_values WHERE workspace_id=w AND task_id=parent AND field_id=field_id_value) THEN RETURN todo_v3.life_result('conflict','field-value-exists',NULL,NULL);END IF;
  ELSE
   SELECT * INTO val FROM todo_v3.field_values WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','field-value-not-found',NULL,NULL);END IF;
   IF val.revision<>todo_v3.wire_revision(c->'baseRevision') THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   parent:=val.task_id;field_id_value:=val.field_id;
  END IF;
  SELECT * INTO fld FROM todo_v3.field_definitions WHERE workspace_id=w AND id=field_id_value;
  IF NOT FOUND OR fld.archived OR NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=parent AND status='pending' AND list_id=fld.list_id) THEN RETURN todo_v3.life_result('rejected','field-not-active',NULL,NULL);END IF;
  IF fld.revision<>br THEN RETURN todo_v3.life_result('conflict','field-revision-conflict',NULL,NULL);END IF;
  IF NOT coalesce(todo_v3.valid_field_value(fld.field_type,fld.options,value_body),false) THEN RETURN todo_v3.life_result('rejected','invalid-field-value',NULL,NULL);END IF;
  IF jsonb_typeof(value_body)='array' THEN SELECT jsonb_agg(x ORDER BY ord) INTO value_body FROM jsonb_array_elements(fld.options) WITH ORDINALITY o(x,ord) WHERE value_body @> jsonb_build_array(x);END IF;
  IF typ='field-value.create' THEN
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'field-value');
   INSERT INTO todo_v3.field_values(workspace_id,id,task_id,field_id,value) VALUES(w,command_id,parent,field_id_value,value_body) RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);
  ELSE
   rev:=val.revision;
   IF val.value IS DISTINCT FROM value_body THEN UPDATE todo_v3.field_values SET value=value_body,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);END IF;
  END IF;
 ELSIF typ='attachment.create' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','taskId','name','size','sha256']) THEN RAISE EXCEPTION 'invalid attachment';END IF;
  parent:=todo_v3.wire_id(c->'taskId');name_value:=todo_v3.wire_text(c->'name',255,true);size_value:=todo_v3.wire_int(c->'size',1,10485760);hash_value:=todo_v3.wire_text(c->'sha256',64,true);
  IF name_value IN('.','..') OR position('/' IN name_value)>0 OR position(chr(92) IN name_value)>0 OR name_value ~ '[[:cntrl:]]' OR hash_value !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid attachment';END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
  IF NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=parent AND status<>'deleted') THEN RETURN todo_v3.life_result('rejected','task-not-active',NULL,NULL);END IF;
  IF (SELECT coalesce(sum(size_bytes),0) FROM todo_v3.attachment_manifests WHERE workspace_id=w)+(SELECT coalesce(sum(size_bytes),0) FROM todo_v3.attachment_gc WHERE workspace_id=w AND NOT completed)+size_value>52428800 OR (SELECT count(*) FROM todo_v3.attachment_manifests WHERE workspace_id=w AND task_id=parent)>=20 THEN RETURN todo_v3.life_result('rejected','attachment-quota',NULL,NULL);END IF;
  INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'attachment');
  INSERT INTO todo_v3.attachment_manifests(workspace_id,id,task_id,name,size_bytes,sha256) VALUES(w,command_id,parent,name_value,size_value,hash_value) RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);
 ELSIF typ='attachment.archive' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','archived']) OR jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archive';END IF;
  br:=todo_v3.wire_revision(c->'baseRevision');flag:=(c->>'archived')::boolean;
  SELECT * INTO att FROM todo_v3.attachment_manifests WHERE workspace_id=w AND id=command_id;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','attachment-not-found',NULL,NULL);END IF;
  IF att.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
  IF NOT flag AND NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=att.task_id AND status<>'deleted') THEN RETURN todo_v3.life_result('rejected','task-not-active',NULL,NULL);END IF;
  rev:=att.revision;
  IF att.archived<>flag THEN UPDATE todo_v3.attachment_manifests SET archived=flag,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);END IF;
 ELSE RAISE EXCEPTION 'unsupported extension command';
 END IF;
 RETURN todo_v3.life_result('accepted',NULL,body,rev);
END $$;
CREATE OR REPLACE FUNCTION todo_v3.schedule_due(actor uuid,w uuid,d uuid,g bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;now_at timestamptz;sr todo_v3.series%ROWTYPE;effective date;last_day date;candidate date;next_day date;target uuid;r jsonb;changes jsonb:='[]'::jsonb;created integer:=0;examined integer:=0;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 -- A read-only member can sync but cannot trigger any mutations.
 IF NOT EXISTS(SELECT 1 FROM todo_v3.members WHERE workspace_id=w AND user_id=actor AND role IN('owner','editor')) THEN RETURN jsonb_build_object('created',0,'examined',0);END IF;
 now_at:=date_trunc('milliseconds',clock_timestamp());
 FOR sr IN SELECT s.* FROM todo_v3.series s
  WHERE s.workspace_id=w AND NOT s.archived AND s.auto_next_day IS NOT NULL
  AND (s.ends_on IS NULL OR s.auto_next_day<=s.ends_on)
  AND (s.frequency<>'completion' OR s.auto_next_day<=s.starts_on)
  AND s.auto_next_day<=todo_v3.effective_series_day(now_at,s.rule_options)
  ORDER BY s.auto_checked_at NULLS FIRST,s.id LIMIT 10
 LOOP
  effective:=todo_v3.effective_series_day(now_at,sr.rule_options);
  candidate:=CASE WHEN sr.frequency='completion' THEN sr.starts_on WHEN sr.rule_options->>'miss'='skip' THEN greatest(sr.auto_next_day,effective) ELSE sr.auto_next_day END;
  last_day:=least(effective,coalesce(sr.ends_on,effective),candidate+CASE WHEN sr.frequency='completion' THEN 0 ELSE 13 END,DATE '9998-12-31');
  next_day:=candidate;
  WHILE candidate<=last_day LOOP
   EXIT WHEN created>=20;
   examined:=examined+1;
   IF todo_v3.occurs_on(sr.frequency,sr.interval_days,sr.starts_on,sr.ends_on,candidate,sr.rule_options)
    AND (sr.period_days IS NULL OR todo_v3.inherited_period(sr.period_days,candidate) IS NOT NULL)
    AND NOT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.series_id=sr.id AND ((t.occurrence_mode='fixed' AND t.occurrence_day=candidate) OR (t.occurrence_mode='completion' AND t.previous_id IS NULL))) THEN
    target:=gen_random_uuid();
    r:=todo_v3.life_apply(w,d,jsonb_build_object('type','series.materialize','id',target,'seriesId',sr.id,'seriesRevision',sr.revision::text,'day',candidate),now_at);
    IF r->>'status'<>'accepted' OR r->'change' IS NULL OR r->'change'='null'::jsonb THEN RAISE EXCEPTION 'automatic occurrence failed';END IF;
    changes:=changes||jsonb_build_array(r->'change');created:=created+1;
   END IF;
   candidate:=candidate+1;next_day:=candidate;
  END LOOP;
  UPDATE todo_v3.series SET auto_next_day=next_day,auto_checked_at=now_at WHERE workspace_id=w AND id=sr.id;
  EXIT WHEN created>=20;
 END LOOP;
 IF created>0 THEN
  h:=h+1;UPDATE todo_v3.workspaces SET head=h WHERE id=w;
  INSERT INTO todo_v3.commits VALUES(w,h,changes);
 END IF;
 RETURN jsonb_build_object('created',created,'examined',examined);
END $$;
REVOKE EXECUTE ON FUNCTION todo_v3.inherited_period(integer,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION todo_v3.inherited_period(integer,date) TO todo_v3_backend;
COMMIT;
