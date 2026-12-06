-- Pending epoch2 component; do not execute separately.
BEGIN;
-- Do not execute this component as an independent migration.
DO $$ BEGIN
 IF current_setting('todo_v3.upgrade_epoch',true) IS DISTINCT FROM '2'
 OR has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'use the fenced epoch2 upgrade bundle';END IF;
END $$;


ALTER TABLE todo_v3.templates ADD COLUMN content jsonb;
CREATE FUNCTION todo_v3.template_expand(input text,project text,day text,list_name text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE remaining text:=input; result text:=''; m text[]; token text; replacement text;
BEGIN
 LOOP
  m:=regexp_match(remaining,'^(.*?)\{\{(项目|日期|清单)\}\}');IF m IS NULL THEN RETURN result||remaining;END IF;
  token:='{{'||m[2]||'}}';replacement:=CASE m[2] WHEN '项目' THEN project WHEN '日期' THEN day ELSE list_name END;
  IF replacement !~ '[^[:space:]]' AND m[2] IN('项目','日期') THEN RETURN NULL;END IF;
  result:=result||m[1]||replacement;remaining:=substr(remaining,char_length(m[1])+char_length(token)+1);
  IF char_length(result)>100000 THEN RETURN NULL;END IF;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION todo_v3.extension_json(w uuid,target uuid) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT body FROM (
 SELECT id,jsonb_build_object('kind','calendar','id',id,'workspaceId',workspace_id,'revision',revision::text,'title',title,'start',start_value,'end',end_value,'archived',archived) body FROM todo_v3.calendar_events WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','template','id',id,'workspaceId',workspace_id,'revision',revision::text,'name',name,'listId',list_id,'title',title,'notes',notes,'priority',priority,'durationMinutes',duration_minutes,'points',points,'archived',archived)||CASE WHEN period_days IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('periodDays',period_days) END||CASE WHEN content IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('content',content) END FROM todo_v3.templates WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','field','id',id,'workspaceId',workspace_id,'revision',revision::text,'listId',list_id,'name',name,'fieldType',field_type,'options',options,'archived',archived) FROM todo_v3.field_definitions WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','field-value','id',id,'workspaceId',workspace_id,'revision',revision::text,'taskId',task_id,'fieldId',field_id,'value',value) FROM todo_v3.field_values WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','smart-list','id',id,'workspaceId',workspace_id,'revision',revision::text,'name',name,'archived',archived,'filter',jsonb_build_object('view',view_name,'text',search_text,'priority',priority,'listId',list_id,'tagId',tag_id)) FROM todo_v3.smart_lists WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','attachment','id',id,'workspaceId',workspace_id,'revision',revision::text,'taskId',task_id,'name',name,'size',size_bytes,'sha256',sha256,'archived',archived) FROM todo_v3.attachment_manifests WHERE workspace_id=w
 ) x WHERE x.id=target
$$;
CREATE OR REPLACE FUNCTION todo_v3.extension_apply(w uuid,c jsonb,now_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE typ text:=c->>'type'; command_id uuid:=todo_v3.wire_id(c->'id'); br bigint; rev bigint; parent uuid; field_id_value uuid;
 title_value text; name_value text; notes_value text; field_type_value text; hash_value text; priority_value integer; duration_value integer; points_value integer; size_value integer;
 a jsonb; b jsonb; opts jsonb; value_body jsonb; flag boolean; body jsonb; period_value integer; period_body jsonb; anchor_day date; template_content jsonb; template_tags uuid[]; checklist_ids uuid[]; child_id uuid; child_text text; child_index integer; child_row todo_v3.checklist_items%ROWTYPE; changes jsonb; instance_body jsonb; target_list uuid; target_start jsonb; project_value text; date_value text; list_name text;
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
  IF NOT todo_v3.exact(c,CASE WHEN typ='template.create' THEN ARRAY['type','id','name','listId','title','notes','priority','durationMinutes','points'] ELSE ARRAY['type','id','name','listId','title','notes','priority','durationMinutes','points','baseRevision','archived'] END || CASE WHEN c?'periodDays' THEN ARRAY['periodDays'] ELSE '{}'::text[] END || CASE WHEN c?'content' THEN ARRAY['content'] ELSE '{}'::text[] END) THEN RAISE EXCEPTION 'invalid template';END IF;
  parent:=todo_v3.wire_id(c->'listId');name_value:=todo_v3.wire_text(c->'name',200,true);title_value:=todo_v3.wire_text(c->'title',1000,true);notes_value:=todo_v3.wire_text(c->'notes',100000,false);
  priority_value:=todo_v3.wire_int(c->'priority',0,3);duration_value:=todo_v3.wire_int(c->'durationMinutes',1,10080);points_value:=todo_v3.wire_int(c->'points',-99999,99999);
  period_value:=CASE WHEN c?'periodDays' AND c->'periodDays'<>'null'::jsonb THEN todo_v3.wire_int(c->'periodDays',1,3660) ELSE NULL END;
  IF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent) THEN RETURN todo_v3.life_result('rejected','list-not-found',NULL,NULL);END IF;
  template_content:=nullif(c->'content','null'::jsonb);
  IF template_content IS NOT NULL THEN
   IF NOT coalesce(todo_v3.exact(template_content,ARRAY['tagIds','checklist']),false) OR jsonb_typeof(template_content->'checklist') IS DISTINCT FROM 'array' OR jsonb_array_length(template_content->'checklist')>40 THEN RAISE EXCEPTION 'invalid template content';END IF;
   template_tags:=todo_v3.id_array(template_content->'tagIds');
   IF EXISTS(SELECT 1 FROM unnest(template_tags) x WHERE NOT EXISTS(SELECT 1 FROM todo_v3.tags WHERE workspace_id=w AND id=x)) THEN RETURN todo_v3.life_result('rejected','tag-not-found',NULL,NULL);END IF;
   PERFORM todo_v3.wire_text(value,1000,true) FROM jsonb_array_elements(template_content->'checklist');
   template_content:=jsonb_set(template_content,'{tagIds}',to_jsonb(template_tags));
  END IF;
  IF typ='template.create' THEN
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'template');
   INSERT INTO todo_v3.templates(workspace_id,id,list_id,name,title,notes,priority,duration_minutes,points,period_days,content) VALUES(w,command_id,parent,name_value,title_value,notes_value,priority_value,duration_value,points_value,period_value,template_content) RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);
  ELSE
   br:=todo_v3.wire_revision(c->'baseRevision');IF jsonb_typeof(c->'archived') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid archive';END IF;flag:=(c->>'archived')::boolean;
   SELECT * INTO tpl FROM todo_v3.templates WHERE workspace_id=w AND id=command_id;
   IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','template-not-found',NULL,NULL);END IF;
   IF tpl.revision<>br THEN RETURN todo_v3.life_result('conflict','revision-conflict',NULL,NULL);END IF;
   rev:=tpl.revision;IF NOT c?'periodDays' THEN period_value:=tpl.period_days;END IF;IF NOT c?'content' THEN template_content:=tpl.content;END IF;
   IF (tpl.list_id,tpl.name,tpl.title,tpl.notes,tpl.priority,tpl.duration_minutes,tpl.points,tpl.archived,tpl.period_days,tpl.content) IS DISTINCT FROM (parent,name_value,title_value,notes_value,priority_value,duration_value,points_value,flag,period_value,template_content) THEN UPDATE todo_v3.templates SET list_id=parent,name=name_value,title=title_value,notes=notes_value,priority=priority_value,duration_minutes=duration_value,points=points_value,archived=flag,period_days=period_value,content=template_content,revision=revision+1 WHERE workspace_id=w AND id=command_id RETURNING revision INTO rev;body:=todo_v3.extension_json(w,command_id);END IF;
  END IF;
 ELSIF typ='template.instantiate' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','templateId','templateRevision']||CASE WHEN c?'anchorDay' THEN ARRAY['anchorDay'] ELSE '{}'::text[] END || CASE WHEN c?'instance' THEN ARRAY['instance'] ELSE '{}'::text[] END || CASE WHEN c?'checklistIds' THEN ARRAY['checklistIds'] ELSE '{}'::text[] END) THEN RAISE EXCEPTION 'invalid template instance';END IF;
  parent:=todo_v3.wire_id(c->'templateId');br:=todo_v3.wire_revision(c->'templateRevision');anchor_day:=CASE WHEN c?'anchorDay' THEN todo_v3.wire_day(c->'anchorDay') ELSE NULL END;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=command_id) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
  SELECT * INTO tpl FROM todo_v3.templates WHERE workspace_id=w AND id=parent;
  IF NOT FOUND OR tpl.archived THEN RETURN todo_v3.life_result('rejected','template-not-active',NULL,NULL);END IF;
  IF tpl.revision<>br THEN RETURN todo_v3.life_result('conflict','template-revision-conflict',NULL,NULL);END IF;
  period_body:=todo_v3.inherited_period(tpl.period_days,anchor_day);IF tpl.period_days IS NOT NULL AND period_body IS NULL THEN RETURN todo_v3.life_result('rejected',CASE WHEN anchor_day IS NULL THEN 'period-anchor-required' ELSE 'period-out-of-range' END,NULL,NULL);END IF;
  instance_body:=c->'instance';target_list:=tpl.list_id;target_start:='null'::jsonb;title_value:=tpl.title;notes_value:=tpl.notes;priority_value:=tpl.priority;duration_value:=tpl.duration_minutes;
  IF c?'instance' THEN
   IF NOT coalesce(todo_v3.exact(instance_body,ARRAY['listId','title','start','durationMinutes','priority','project']),false) THEN RAISE EXCEPTION 'invalid template instance';END IF;
   target_list:=todo_v3.wire_id(instance_body->'listId');target_start:=instance_body->'start';title_value:=todo_v3.wire_text(instance_body->'title',1000,true);project_value:=todo_v3.wire_text(instance_body->'project',100,false);
   duration_value:=todo_v3.wire_int(instance_body->'durationMinutes',1,10080);priority_value:=todo_v3.wire_int(instance_body->'priority',0,3);
   IF target_start<>'null'::jsonb AND (NOT coalesce(todo_v3.valid_temporal(target_start),false) OR target_start->>'kind' NOT IN('date','floating')) THEN RAISE EXCEPTION 'invalid template start';END IF;
   date_value:=coalesce(target_start->>'date',left(target_start->>'dateTime',10),'');
  END IF;
  SELECT name INTO list_name FROM todo_v3.lists WHERE workspace_id=w AND id=target_list;
  IF NOT FOUND THEN RETURN todo_v3.life_result('rejected','list-not-found',NULL,NULL);END IF;
  template_tags:=todo_v3.id_array(coalesce(tpl.content->'tagIds','[]'::jsonb));
  IF EXISTS(SELECT 1 FROM unnest(template_tags) x WHERE NOT EXISTS(SELECT 1 FROM todo_v3.tags WHERE workspace_id=w AND id=x)) THEN RETURN todo_v3.life_result('rejected','tag-not-found',NULL,NULL);END IF;
  checklist_ids:=todo_v3.id_array(coalesce(c->'checklistIds','[]'::jsonb));
  IF c?'checklistIds' AND (cardinality(checklist_ids) NOT BETWEEN 1 AND 40 OR command_id=ANY(checklist_ids)) THEN RAISE EXCEPTION 'invalid template checklist identities';END IF;
  IF cardinality(checklist_ids)<>jsonb_array_length(coalesce(tpl.content->'checklist','[]'::jsonb)) THEN RETURN todo_v3.life_result('rejected','template-checklist-mismatch',NULL,NULL);END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=ANY(checklist_ids)) THEN RETURN todo_v3.life_result('conflict','identity-reserved',NULL,NULL);END IF;
  IF c?'instance' THEN
   title_value:=todo_v3.template_expand(title_value,project_value,date_value,list_name);notes_value:=todo_v3.template_expand(notes_value,project_value,date_value,list_name);
   IF title_value IS NULL OR notes_value IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(tpl.content->'checklist','[]'::jsonb)) x WHERE todo_v3.template_expand(x,project_value,date_value,list_name) IS NULL) THEN RETURN todo_v3.life_result('rejected','template-variable-required',NULL,NULL);END IF;
  END IF;
  IF title_value !~ '[^[:space:]]' OR char_length(title_value)>1000 OR char_length(notes_value)>100000 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(tpl.content->'checklist','[]'::jsonb)) x WHERE (CASE WHEN c?'instance' THEN todo_v3.template_expand(x,project_value,date_value,list_name) ELSE x END) !~ '[^[:space:]]' OR char_length(CASE WHEN c?'instance' THEN todo_v3.template_expand(x,project_value,date_value,list_name) ELSE x END)>1000) THEN RETURN todo_v3.life_result('rejected','template-expanded-content-invalid',NULL,NULL);END IF;
  INSERT INTO todo_v3.entity_ids VALUES(w,command_id,'task');
  INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,duration_minutes,points,status,created_at,updated_at,task_period,start_value) VALUES(w,command_id,target_list,title_value,notes_value,priority_value,duration_value,tpl.points,'pending',now_at,now_at,period_body,target_start) RETURNING * INTO task;
  INSERT INTO todo_v3.task_tags SELECT w,command_id,unnest(template_tags);
  rev:=task.revision;body:=todo_v3.task_json(task);
  IF cardinality(checklist_ids)>0 THEN
   changes:=jsonb_build_array(body);child_index:=0;
   FOR child_id IN SELECT value::uuid FROM jsonb_array_elements_text(c->'checklistIds') LOOP
    child_text:=tpl.content->'checklist'->>child_index;child_index:=child_index+1;
    IF c?'instance' THEN child_text:=todo_v3.template_expand(child_text,project_value,date_value,list_name);END IF;
    INSERT INTO todo_v3.entity_ids VALUES(w,child_id,'checklist');
    INSERT INTO todo_v3.checklist_items(workspace_id,id,task_id,text,sort_key) VALUES(w,child_id,command_id,child_text,lpad(to_hex(child_index),4,'0')||repeat('0',12)) RETURNING * INTO child_row;
    changes:=changes||jsonb_build_array(todo_v3.checklist_json(child_row));
   END LOOP;
   body:=changes;
  END IF;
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
 IF internal_member IS NULL OR internal_member AND (typ IN('transaction.apply','list.reorder','list.statusConfig','task.completeBatch','series.advance','task.undoEdit','checklist.append','checklist.reorderWindow') OR op->'predecessor' IS DISTINCT FROM 'null'::jsonb) THEN RAISE EXCEPTION 'invalid transaction member' USING ERRCODE='22023';END IF;
 dep:=op->'predecessor';
 IF dep IS DISTINCT FROM 'null'::jsonb THEN
  IF typ IN('transaction.apply','task.completeBatch','series.advance','list.reorder','list.statusConfig','task.undoEdit','checklist.reorderWindow') THEN RAISE EXCEPTION 'batch requires confirmed inputs';END IF;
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
   IF tx_member->>'type' IS NULL OR tx_member->>'type' IN('transaction.apply','list.reorder','list.statusConfig','task.completeBatch','series.advance','task.undoEdit','checklist.append','checklist.reorderWindow') OR (tx_member->>'type'='template.instantiate' AND tx_member?'checklistIds') OR tx_id=ANY(tx_ids) THEN RAISE EXCEPTION 'invalid transaction member' USING ERRCODE='22023';END IF;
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
 ELSIF typ IN('habit.create','habit.edit','habit.checkin','habit.correct','habit.increment','focus.start','focus.pause','focus.resume','focus.finish','focus.cancel','focus.takeover','series.create','series.edit','series.materialize','series.advance','task.points','reward.create','reward.edit','reward.redeem','reward.refund') THEN
  life:=todo_v3.life_apply(w,d,c,now_at);
  status:=life->>'status';reason:=life->>'reason';entity_revision:=(life->>'revision')::bigint;change:=nullif(life->'change','null'::jsonb);
 ELSIF typ='list.create' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','name']) OR jsonb_typeof(c->'name') IS DISTINCT FROM 'string' OR char_length(c->>'name') NOT BETWEEN 1 AND 200 OR c->>'name' !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid list'; END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'list'); INSERT INTO todo_v3.lists(workspace_id,id,name) VALUES(w,target,c->>'name') RETURNING * INTO l;change:=todo_v3.list_json(l);END IF;
 ELSIF typ IN('folder.create','tag.create','section.create') THEN
  IF NOT coalesce(todo_v3.exact(c,CASE WHEN typ='section.create' THEN ARRAY['type','id','name','listId'] ELSE ARRAY['type','id','name'] END),false) OR jsonb_typeof(c->'name') IS DISTINCT FROM 'string' OR char_length(c->>'name') NOT BETWEEN 1 AND 200 OR c->>'name' !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid catalog';END IF;
  IF typ='section.create' THEN
   parent_list:=(c->>'listId')::uuid;
   IF parent_list IS NULL OR c->>'listId' IS DISTINCT FROM parent_list::text THEN RAISE EXCEPTION 'invalid list identity';END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSIF typ='section.create' AND NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent_list) THEN status:='rejected';reason:='list-not-found';
  ELSE
   catalog_kind:=split_part(typ,'.',1);INSERT INTO todo_v3.entity_ids VALUES(w,target,catalog_kind);
   IF catalog_kind='folder' THEN INSERT INTO todo_v3.folders(workspace_id,id,name) VALUES(w,target,c->>'name');
   ELSIF catalog_kind='tag' THEN INSERT INTO todo_v3.tags(workspace_id,id,name) VALUES(w,target,c->>'name');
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
   IF NOT coalesce(todo_v3.exact(p,ARRAY['durationMinutes','points','startDate']||CASE WHEN p?'sectionId' THEN ARRAY['sectionId'] ELSE '{}'::text[] END),false) THEN RAISE EXCEPTION 'invalid initial task attributes';END IF;
   PERFORM todo_v3.wire_int(p->'durationMinutes',1,10080);PERFORM todo_v3.wire_int(p->'points',-99999,99999);
   IF p->'startDate'<>'null'::jsonb THEN PERFORM todo_v3.wire_day(p->'startDate');END IF;
  END IF;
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
  ELSIF par IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.tasks parent_task WHERE parent_task.workspace_id=w AND parent_task.id=par AND parent_task.list_id=parent_list AND parent_task.status='pending' AND parent_task.revision=member_rev) THEN status:='conflict';reason:='parent-conflict';
  ELSE
   IF par IS NOT NULL THEN SELECT parent_task.section_id INTO sec FROM todo_v3.tasks parent_task WHERE parent_task.workspace_id=w AND parent_task.id=par;END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,target,'task');
   INSERT INTO todo_v3.tasks(workspace_id,id,list_id,section_id,parent_id,title,notes,priority,status,created_at,updated_at,duration_minutes,points,start_value) VALUES(w,target,parent_list,sec,par,c->>'title',c->>'notes',(c->>'priority')::smallint,'pending',now_at,now_at,coalesce((p->>'durationMinutes')::int,30),coalesce((p->>'points')::int,0),CASE WHEN p->>'startDate' IS NULL THEN 'null'::jsonb ELSE jsonb_build_object('kind','date','date',p->>'startDate') END) RETURNING * INTO r;change:=todo_v3.task_json(r);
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
REVOKE EXECUTE ON FUNCTION todo_v3.template_expand(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION todo_v3.template_expand(text,text,text,text) TO todo_v3_backend;
COMMIT;
