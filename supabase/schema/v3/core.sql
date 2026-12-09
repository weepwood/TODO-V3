-- Fresh V3 schema; no legacy migration or live database access. Run only in a
-- dedicated development database until the complete application is ready.
BEGIN;
CREATE SCHEMA todo_v3;
REVOKE ALL ON SCHEMA todo_v3 FROM PUBLIC;
CREATE TABLE todo_v3.workspaces(
 id uuid PRIMARY KEY,
 head bigint NOT NULL DEFAULT 0 CHECK(head>=0),
 floor bigint NOT NULL DEFAULT 0 CHECK(floor>=0 AND floor<=head)
);
CREATE TABLE todo_v3.members(
 workspace_id uuid NOT NULL REFERENCES todo_v3.workspaces(id),
 user_id uuid NOT NULL, role text NOT NULL CHECK(role IN('owner','editor','reader')),
 PRIMARY KEY(workspace_id,user_id)
);
CREATE TABLE todo_v3.personal_workspaces(user_id uuid PRIMARY KEY,workspace_id uuid NOT NULL UNIQUE,FOREIGN KEY(workspace_id,user_id) REFERENCES todo_v3.members(workspace_id,user_id));
CREATE TABLE todo_v3.devices(
 workspace_id uuid NOT NULL,
 device_id uuid NOT NULL, user_id uuid NOT NULL,
 generation bigint NOT NULL DEFAULT 1 CHECK(generation>0), revoked boolean NOT NULL DEFAULT false, ack_cursor bigint NOT NULL DEFAULT 0 CHECK(ack_cursor>=0),
 receipts_redacted boolean NOT NULL DEFAULT false CHECK(NOT receipts_redacted OR revoked),
 PRIMARY KEY(workspace_id,device_id),
 FOREIGN KEY(workspace_id,user_id) REFERENCES todo_v3.members(workspace_id,user_id)
);
CREATE TABLE todo_v3.entity_ids(
 workspace_id uuid NOT NULL REFERENCES todo_v3.workspaces(id),
 id uuid NOT NULL, kind text NOT NULL CHECK(kind IN('list','task','folder','tag','section','checklist','reminder','habit','checkin','focus','series','reward','redemption','calendar','template','field','field-value','attachment','smart-list')),
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,id,kind)
);
CREATE TABLE todo_v3.folders(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('folder'::text) STORED,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.tags(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('tag'::text) STORED,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.lists(
 workspace_id uuid NOT NULL, id uuid NOT NULL,
 kind text GENERATED ALWAYS AS ('list'::text) STORED,
 folder_id uuid,
 FOREIGN KEY(workspace_id,folder_id) REFERENCES todo_v3.folders(workspace_id,id),
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 status_config jsonb CHECK(status_config IS NULL OR jsonb_typeof(status_config)='object')
);
CREATE TABLE todo_v3.sections(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('section'::text) STORED,list_id uuid NOT NULL,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,list_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,list_id) REFERENCES todo_v3.lists(workspace_id,id)
);
CREATE TABLE todo_v3.series(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('series'::text) STORED,list_id uuid NOT NULL,
 frequency text NOT NULL CHECK(frequency IN('daily','weekly','monthly','completion','workdays','weekdays','monthly-rule')),interval_days integer NOT NULL CHECK(interval_days BETWEEN 1 AND 365),
 starts_on date NOT NULL,ends_on date,archived boolean NOT NULL DEFAULT false,
 rule_options jsonb,auto_next_day date,auto_checked_at timestamptz,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 1000 AND title ~ '[^[:space:]]'),
 notes text NOT NULL CHECK(char_length(notes)<=100000),priority smallint NOT NULL CHECK(priority BETWEEN 0 AND 3),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 CHECK(starts_on BETWEEN DATE '1900-01-01' AND DATE '9998-12-31' AND (ends_on IS NULL OR ends_on BETWEEN starts_on AND DATE '9998-12-31')),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,list_id) REFERENCES todo_v3.lists(workspace_id,id)
);
CREATE TABLE todo_v3.tasks(
 workspace_id uuid NOT NULL,id uuid NOT NULL,
 kind text GENERATED ALWAYS AS ('task'::text) STORED,
 list_id uuid NOT NULL,section_id uuid,parent_id uuid,
 sort_key text COLLATE "C" NOT NULL DEFAULT '7fffffffffffffff' CHECK(sort_key ~ '^[0-9a-f]{16}$' AND sort_key NOT IN('0000000000000000','ffffffffffffffff')),
 start_value jsonb NOT NULL DEFAULT 'null'::jsonb,deadline_value jsonb NOT NULL DEFAULT 'null'::jsonb,
 duration_minutes integer NOT NULL DEFAULT 30 CHECK(duration_minutes BETWEEN 1 AND 10080),
 points integer NOT NULL DEFAULT 0 CHECK(points BETWEEN -99999 AND 99999),
 series_id uuid,occurrence_day date,rule_revision bigint,occurrence_mode text,previous_id uuid,occurrence_completed_on date,
 CHECK((series_id IS NULL AND occurrence_day IS NULL AND rule_revision IS NULL AND occurrence_mode IS NULL AND previous_id IS NULL AND occurrence_completed_on IS NULL) OR
  (series_id IS NOT NULL AND occurrence_day IS NOT NULL AND rule_revision IS NOT NULL AND rule_revision>0 AND occurrence_day BETWEEN DATE '1900-01-01' AND DATE '9998-12-31' AND occurrence_mode IS NOT NULL AND occurrence_mode IN('fixed','completion') AND
   (occurrence_mode='completion' OR previous_id IS NULL AND occurrence_completed_on IS NULL) AND (occurrence_completed_on IS NULL OR occurrence_completed_on BETWEEN DATE '1900-01-01' AND DATE '9998-12-31') AND previous_id IS DISTINCT FROM id)),
 FOREIGN KEY(workspace_id,previous_id) REFERENCES todo_v3.tasks(workspace_id,id),
 FOREIGN KEY(workspace_id,series_id) REFERENCES todo_v3.series(workspace_id,id),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 1000 AND title ~ '[^[:space:]]'),
 notes text NOT NULL CHECK(char_length(notes)<=100000),
 priority smallint NOT NULL CHECK(priority BETWEEN 0 AND 3),
 status text NOT NULL CHECK(status IN('pending','completed','deleted')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 title_rev bigint NOT NULL DEFAULT 1 CHECK(title_rev BETWEEN 1 AND revision),notes_rev bigint NOT NULL DEFAULT 1 CHECK(notes_rev BETWEEN 1 AND revision),priority_rev bigint NOT NULL DEFAULT 1 CHECK(priority_rev BETWEEN 1 AND revision),lifecycle_rev bigint NOT NULL DEFAULT 1 CHECK(lifecycle_rev BETWEEN 1 AND revision),
 created_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,completed_at timestamptz,deleted_at timestamptz,
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,list_id) REFERENCES todo_v3.lists(workspace_id,id),
 FOREIGN KEY(workspace_id,list_id,section_id) REFERENCES todo_v3.sections(workspace_id,list_id,id),
 FOREIGN KEY(workspace_id,parent_id) REFERENCES todo_v3.tasks(workspace_id,id),
 CHECK(parent_id IS DISTINCT FROM id),
 CHECK(occurrence_mode IS DISTINCT FROM 'completion' OR status='deleted' OR (status='completed')=(occurrence_completed_on IS NOT NULL)),
 CHECK(updated_at>=created_at AND (completed_at IS NULL OR completed_at BETWEEN created_at AND updated_at) AND (deleted_at IS NULL OR deleted_at BETWEEN created_at AND updated_at)),
 CHECK((status='pending' AND completed_at IS NULL AND deleted_at IS NULL) OR (status='completed' AND completed_at IS NOT NULL AND deleted_at IS NULL) OR (status='deleted' AND deleted_at IS NOT NULL)),
 manual_progress integer CHECK(manual_progress BETWEEN 0 AND 100),
 pending_stage text NOT NULL DEFAULT 'todo' CHECK(pending_stage IN('todo','doing')),
 custom_stage_id text CHECK(custom_stage_id ~ '^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 plan jsonb CHECK(plan IS NULL OR jsonb_typeof(plan)='object')
);
CREATE UNIQUE INDEX fixed_occurrence_identity ON todo_v3.tasks(workspace_id,series_id,occurrence_day) WHERE occurrence_mode='fixed';
CREATE UNIQUE INDEX completion_initial_identity ON todo_v3.tasks(workspace_id,series_id) WHERE occurrence_mode='completion' AND previous_id IS NULL;
CREATE UNIQUE INDEX completion_successor_identity ON todo_v3.tasks(workspace_id,series_id,previous_id) WHERE occurrence_mode='completion' AND previous_id IS NOT NULL;
CREATE INDEX tasks_by_list ON todo_v3.tasks(workspace_id,list_id,sort_key,id);
CREATE INDEX tasks_by_parent ON todo_v3.tasks(workspace_id,parent_id);
CREATE TABLE todo_v3.task_tags(
 workspace_id uuid NOT NULL,task_id uuid NOT NULL,tag_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,task_id,tag_id),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id),
 FOREIGN KEY(workspace_id,tag_id) REFERENCES todo_v3.tags(workspace_id,id)
);
CREATE TABLE todo_v3.task_dependencies(
 workspace_id uuid NOT NULL,task_id uuid NOT NULL,dependency_id uuid NOT NULL CHECK(dependency_id<>task_id),
 PRIMARY KEY(workspace_id,task_id,dependency_id),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id),
 FOREIGN KEY(workspace_id,dependency_id) REFERENCES todo_v3.tasks(workspace_id,id)
);
CREATE INDEX dependencies_by_target ON todo_v3.task_dependencies(workspace_id,dependency_id);
CREATE TABLE todo_v3.checklist_items(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('checklist'::text) STORED,task_id uuid NOT NULL,
 text text NOT NULL CHECK(char_length(text) BETWEEN 1 AND 1000 AND text ~ '[^[:space:]]'),done boolean NOT NULL DEFAULT false,
 sort_key text COLLATE "C" NOT NULL CHECK(sort_key ~ '^[0-9a-f]{16}$' AND sort_key NOT IN('0000000000000000','ffffffffffffffff')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id)
);
CREATE INDEX checklist_by_task ON todo_v3.checklist_items(workspace_id,task_id,sort_key,id);
CREATE TABLE todo_v3.reminders(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('reminder'::text) STORED,task_id uuid NOT NULL,
 when_value jsonb NOT NULL,enabled boolean NOT NULL DEFAULT true,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id)
);
CREATE INDEX reminders_by_task ON todo_v3.reminders(workspace_id,task_id,id);
CREATE TABLE todo_v3.habits(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('habit'::text) STORED,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 mode text NOT NULL CHECK(mode IN('binary','quantity')),target integer NOT NULL CHECK(target BETWEEN 1 AND 1000000000),
 unit text NOT NULL CHECK(char_length(unit)<=32),archived boolean NOT NULL DEFAULT false,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 CHECK((mode='binary' AND target=1 AND unit='') OR (mode='quantity' AND unit ~ '[^[:space:]]')),
 UNIQUE(workspace_id,id,mode),FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.checkins(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('checkin'::text) STORED,
 habit_id uuid NOT NULL,mode text NOT NULL,day date NOT NULL CHECK(day BETWEEN DATE '1900-01-01' AND DATE '9998-12-31'),
 amount integer NOT NULL CHECK(amount BETWEEN 0 AND 1000000000),revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,habit_id,day),
 CHECK(mode='quantity' OR mode='binary' AND amount<=1),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,habit_id,mode) REFERENCES todo_v3.habits(workspace_id,id,mode)
);
ALTER TABLE todo_v3.checkins ADD COLUMN target_at_record integer CHECK(target_at_record BETWEEN 1 AND 1000000000), ADD COLUMN target_revision bigint CHECK(target_revision>0);
ALTER TABLE todo_v3.checkins ADD CONSTRAINT checkin_target_snapshot CHECK((target_at_record IS NULL)=(target_revision IS NULL) AND (mode='quantity' OR target_at_record IS NULL OR target_at_record=1));
CREATE TABLE todo_v3.focus_sessions(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('focus'::text) STORED,task_id uuid,
 owner_device_id uuid NOT NULL,started_at timestamptz NOT NULL,ended_at timestamptz,
 status text NOT NULL CHECK(status IN('running','finished','cancelled')),revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),
 CHECK((status='running' AND ended_at IS NULL) OR (status='finished' AND ended_at IS NOT NULL AND ended_at-started_at BETWEEN INTERVAL '1 minute' AND INTERVAL '24 hours') OR (status='cancelled' AND ended_at IS NOT NULL AND ended_at>=started_at)),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id),
 FOREIGN KEY(workspace_id,owner_device_id) REFERENCES todo_v3.devices(workspace_id,device_id)
);
CREATE UNIQUE INDEX one_running_focus ON todo_v3.focus_sessions(workspace_id) WHERE status='running';
ALTER TABLE todo_v3.focus_sessions ADD COLUMN paused_at timestamptz, ADD COLUMN paused_ms bigint NOT NULL DEFAULT 0, ADD COLUMN clock_at timestamptz, ADD COLUMN target_minutes integer CHECK(target_minutes BETWEEN 1 AND 1440);
ALTER TABLE todo_v3.focus_sessions DROP CONSTRAINT focus_sessions_check;
ALTER TABLE todo_v3.focus_sessions ADD CONSTRAINT focus_clock_valid CHECK(
 paused_ms>=0 AND ((clock_at IS NULL AND paused_at IS NULL AND paused_ms=0) OR (clock_at IS NOT NULL AND clock_at>=started_at AND paused_ms<=extract(epoch FROM clock_at-started_at)*1000 AND (paused_at IS NULL OR (status='running' AND paused_at=clock_at)) AND (ended_at IS NULL OR ended_at>=clock_at)))
 AND ((status='running' AND ended_at IS NULL) OR (status='finished' AND ended_at IS NOT NULL AND extract(epoch FROM ended_at-started_at)*1000-paused_ms BETWEEN 60000 AND 86400000) OR (status='cancelled' AND ended_at IS NOT NULL AND ended_at>=started_at))
);

CREATE TABLE todo_v3.rewards(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('reward'::text) STORED,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 100 AND name ~ '[^[:space:]]'),cost integer NOT NULL CHECK(cost BETWEEN 1 AND 99999),
 archived boolean NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.redemptions(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('redemption'::text) STORED,reward_id uuid NOT NULL,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 100 AND name ~ '[^[:space:]]'),cost integer NOT NULL CHECK(cost BETWEEN 1 AND 99999),
 created_at timestamptz NOT NULL,refunded_at timestamptz,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 CHECK(refunded_at IS NULL OR refunded_at>=created_at),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,reward_id) REFERENCES todo_v3.rewards(workspace_id,id)
);
CREATE INDEX completed_task_points ON todo_v3.tasks(workspace_id) INCLUDE(points) WHERE status='completed' AND points<>0;
CREATE INDEX active_redemption_points ON todo_v3.redemptions(workspace_id) INCLUDE(cost) WHERE refunded_at IS NULL;
CREATE TABLE todo_v3.calendar_events(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('calendar'::text) STORED,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 1000 AND title ~ '[^[:space:]]'),
 start_value jsonb NOT NULL,end_value jsonb NOT NULL,archived boolean NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.templates(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('template'::text) STORED,list_id uuid NOT NULL,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 1000 AND title ~ '[^[:space:]]'),notes text NOT NULL CHECK(char_length(notes)<=100000),
 priority integer NOT NULL CHECK(priority BETWEEN 0 AND 3),duration_minutes integer NOT NULL CHECK(duration_minutes BETWEEN 1 AND 10080),points integer NOT NULL CHECK(points BETWEEN -99999 AND 99999),
 archived boolean NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,list_id) REFERENCES todo_v3.lists(workspace_id,id)
);
CREATE TABLE todo_v3.field_definitions(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('field'::text) STORED,list_id uuid NOT NULL,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 40 AND name ~ '[^[:space:]]'),field_type text NOT NULL CHECK(field_type IN('text','number','date','boolean','select','multi','url')),options jsonb NOT NULL,
 archived boolean NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,list_id) REFERENCES todo_v3.lists(workspace_id,id)
);
CREATE TABLE todo_v3.field_values(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('field-value'::text) STORED,task_id uuid NOT NULL,field_id uuid NOT NULL,
 value jsonb NOT NULL,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,task_id,field_id),FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id),FOREIGN KEY(workspace_id,field_id) REFERENCES todo_v3.field_definitions(workspace_id,id)
);
CREATE TABLE todo_v3.smart_lists(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('smart-list'::text) STORED,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 view_name text NOT NULL CHECK(view_name IN('all','today','upcoming','overdue','someday','completed','recurring')),
 search_text text NOT NULL CHECK(char_length(search_text)<=200),
 priority integer CHECK(priority BETWEEN 0 AND 3),list_id uuid,tag_id uuid,
 archived boolean NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,list_id) REFERENCES todo_v3.lists(workspace_id,id),
 FOREIGN KEY(workspace_id,tag_id) REFERENCES todo_v3.tags(workspace_id,id)
);
CREATE TABLE todo_v3.attachment_manifests(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('attachment'::text) STORED,task_id uuid NOT NULL,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 255 AND name ~ '[^[:space:]]' AND name NOT IN('.','..') AND position('/' IN name)=0 AND position(chr(92) IN name)=0 AND name !~ '[[:cntrl:]]'),
 size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 10485760),sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 archived boolean NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id)
);
CREATE INDEX attachment_by_task ON todo_v3.attachment_manifests(workspace_id,task_id,id);
CREATE INDEX fields_by_list ON todo_v3.field_definitions(workspace_id,list_id,id);
-- Content-free permanent identity. Only maintenance can retire a task.
CREATE TABLE todo_v3.task_tombstones(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('task'::text) STORED,
 revision bigint NOT NULL CHECK(revision>=3),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
-- Preserve globally reserved identities without retaining child content.
CREATE TABLE todo_v3.child_tombstones(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text NOT NULL CHECK(kind IN('checklist','reminder','field-value','attachment','section')),
 revision bigint NOT NULL CHECK(revision>=2),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
-- Durable upload reservations deliberately have no automatic expiry. A crash
-- or ambiguous object-store write must block retirement until reconciled.
CREATE TABLE todo_v3.attachment_uploads(
 workspace_id uuid NOT NULL,attachment_id uuid NOT NULL,token uuid NOT NULL,
 device_id uuid NOT NULL,generation bigint NOT NULL CHECK(generation>0),
 PRIMARY KEY(workspace_id,attachment_id,token),
 FOREIGN KEY(workspace_id,attachment_id) REFERENCES todo_v3.attachment_manifests(workspace_id,id),
 FOREIGN KEY(workspace_id,device_id) REFERENCES todo_v3.devices(workspace_id,device_id)
);
CREATE TABLE todo_v3.attachment_gc(
 workspace_id uuid NOT NULL,id uuid NOT NULL,sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 10485760),completed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,id),FOREIGN KEY(workspace_id,id) REFERENCES todo_v3.child_tombstones(workspace_id,id)
);
CREATE INDEX attachment_gc_pending ON todo_v3.attachment_gc(workspace_id,id) WHERE NOT completed;
CREATE TABLE todo_v3.receipts(
 workspace_id uuid NOT NULL,operation_id uuid NOT NULL,device_id uuid NOT NULL,
 generation bigint NOT NULL CHECK(generation>0),request jsonb NOT NULL,receipt jsonb NOT NULL,undo_patch jsonb,
 PRIMARY KEY(workspace_id,operation_id),
 FOREIGN KEY(workspace_id,device_id) REFERENCES todo_v3.devices(workspace_id,device_id)
);
CREATE TABLE todo_v3.commits(
 workspace_id uuid NOT NULL REFERENCES todo_v3.workspaces(id),cursor bigint NOT NULL CHECK(cursor>0),
 changes jsonb NOT NULL CHECK(jsonb_typeof(changes)='array' AND jsonb_array_length(changes) BETWEEN 1 AND 1000),
 PRIMARY KEY(workspace_id,cursor)
);
-- Private tables: no browser/anon/authenticated grant; only a trusted backend
-- role gets narrow privileges through explicit deployment configuration.
ALTER TABLE todo_v3.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.personal_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.entity_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.task_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.task_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.series ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.field_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.field_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.smart_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.attachment_manifests ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.task_tombstones ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.child_tombstones ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.attachment_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.attachment_gc ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.commits ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION todo_v3.exact(v jsonb,fields text[]) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT CASE WHEN jsonb_typeof(v)='object' THEN (SELECT count(*)=cardinality(fields) AND coalesce(bool_and(k=ANY(fields)),false) FROM jsonb_object_keys(v) k) ELSE false END
$$;
-- Civil, floating, absolute and explicitly resolved zoned values. PostgreSQL
-- validates the same wall time as the TS client, including a DST fold choice.
CREATE FUNCTION todo_v3.valid_temporal(v jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE k text; d text; wall text; z text; stamp text; u timestamptz;
BEGIN
 IF v='null'::jsonb THEN RETURN true;END IF;
 IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN RETURN false;END IF;
 k:=v->>'kind';
 IF k='date' THEN
  IF NOT todo_v3.exact(v,ARRAY['kind','date']) OR jsonb_typeof(v->'date') IS DISTINCT FROM 'string' THEN RETURN false;END IF;
  d:=v->>'date';
 ELSIF k IN('floating','zoned') THEN
  IF NOT todo_v3.exact(v,CASE WHEN k='floating' THEN ARRAY['kind','dateTime'] ELSE ARRAY['kind','dateTime','timeZone','timestamp'] END) OR jsonb_typeof(v->'dateTime') IS DISTINCT FROM 'string' THEN RETURN false;END IF;
  wall:=v->>'dateTime';
  IF wall !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RETURN false;END IF;
  d:=left(wall,10);
 ELSIF k='instant' THEN
  IF NOT todo_v3.exact(v,ARRAY['kind','timestamp']) THEN RETURN false;END IF;
 ELSE RETURN false;
 END IF;
 IF d IS NOT NULL AND (d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR left(d,4) NOT BETWEEN '1900' AND '9998' OR to_char(d::date,'YYYY-MM-DD')<>d) THEN RETURN false;END IF;
 IF k IN('date','floating') THEN RETURN true;END IF;
 IF jsonb_typeof(v->'timestamp') IS DISTINCT FROM 'string' THEN RETURN false;END IF;
 stamp:=v->>'timestamp';
 IF stamp !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9][.][0-9]{3}Z$' OR left(stamp,4) NOT BETWEEN '1900' AND '9998' THEN RETURN false;END IF;
 u:=stamp::timestamptz;
 IF to_char(u AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>stamp THEN RETURN false;END IF;
 IF k='instant' THEN RETURN true;END IF;
 z:=v->>'timeZone';
 IF jsonb_typeof(v->'timeZone') IS DISTINCT FROM 'string' OR char_length(z)>100 OR (z<>'UTC' AND z !~ '^[A-Za-z_]+(/[A-Za-z0-9_+\-]+)+$') OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=z) OR right(stamp,8)<>':00.000Z' THEN RETURN false;END IF;
 RETURN to_char(u AT TIME ZONE z,'YYYY-MM-DD"T"HH24:MI')=wall;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_parameter_value THEN RETURN false;
END $$;
ALTER TABLE todo_v3.tasks ADD CHECK(coalesce(todo_v3.valid_temporal(start_value),false)), ADD CHECK(coalesce(todo_v3.valid_temporal(deadline_value),false));
CREATE FUNCTION todo_v3.valid_reminder_when(v jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE n numeric;
BEGIN
 IF v->>'kind'='relative' THEN
  IF NOT coalesce(todo_v3.exact(v,ARRAY['kind','anchor','beforeMinutes']),false) OR jsonb_typeof(v->'anchor') IS DISTINCT FROM 'string' OR v->>'anchor' NOT IN('start','deadline') OR jsonb_typeof(v->'beforeMinutes') IS DISTINCT FROM 'number' THEN RETURN false;END IF;
  n:=(v->>'beforeMinutes')::numeric;
  RETURN n BETWEEN 0 AND 10080 AND trunc(n)=n;
 END IF;
 RETURN coalesce(todo_v3.valid_temporal(v),false) AND v->>'kind' IN('floating','instant','zoned') AND jsonb_typeof(v)='object';
END $$;
ALTER TABLE todo_v3.reminders ADD CONSTRAINT reminders_when_valid CHECK(coalesce(todo_v3.valid_reminder_when(when_value),false));
CREATE FUNCTION todo_v3.iso(v timestamptz) RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT to_char(v AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;
CREATE FUNCTION todo_v3.valid_list_appearance(v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(todo_v3.exact(v,ARRAY['color','icon']) AND jsonb_typeof(v->'color')='string' AND char_length(v->>'color')=7 AND v->>'color' ~ '^#[0-9a-f]{6}$' AND jsonb_typeof(v->'icon')='string' AND v->>'icon' IN('','icon:inbox','icon:layers','icon:briefcase','icon:home','icon:book','icon:game','icon:star','icon:heart','icon:calendar','icon:code','icon:coffee','icon:shopping','icon:music','icon:travel','icon:fitness','icon:leaf','icon:target','icon:folder','emoji:📥','emoji:💼','emoji:🏠','emoji:📚','emoji:🎮','emoji:⭐','emoji:❤️','emoji:📅','emoji:💻','emoji:☕','emoji:🛒','emoji:🎵','emoji:✈️','emoji:🏃','emoji:🌿','emoji:🎯','emoji:📁','emoji:💡','emoji:🎨','emoji:💰','emoji:🧘','emoji:📝','emoji:🍀','emoji:🐱'),false)
$$;
ALTER TABLE todo_v3.lists ADD COLUMN appearance jsonb CHECK(appearance IS NULL OR todo_v3.valid_list_appearance(appearance));
ALTER TABLE todo_v3.folders ADD COLUMN color text CHECK(color IS NULL OR (char_length(color)=7 AND color ~ '^#[0-9a-f]{6}$'));
ALTER TABLE todo_v3.tags ADD COLUMN color text CHECK(color IS NULL OR (char_length(color)=7 AND color ~ '^#[0-9a-f]{6}$'));

CREATE FUNCTION todo_v3.list_json(r todo_v3.lists) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','list','id',r.id,'workspaceId',r.workspace_id,'revision',r.revision::text,'name',r.name,'folderId',r.folder_id)||CASE WHEN r.status_config IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('statusConfig',r.status_config) END||coalesce(r.appearance,'{}'::jsonb)
$$;
CREATE FUNCTION todo_v3.catalog_json(w uuid,target uuid) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT body FROM (
 SELECT id, jsonb_build_object('kind','folder','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name)||CASE WHEN color IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('color',color) END body FROM todo_v3.folders WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','tag','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name)||CASE WHEN color IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('color',color) END FROM todo_v3.tags WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','section','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name,'listId',list_id) FROM todo_v3.sections WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.list_json(l) FROM todo_v3.lists l WHERE workspace_id=w
 ) x WHERE id=target
$$;
CREATE FUNCTION todo_v3.checklist_json(r todo_v3.checklist_items) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','checklist','workspaceId',r.workspace_id,'id',r.id,'revision',r.revision::text,'taskId',r.task_id,'text',r.text,'done',r.done,'sortKey',r.sort_key)
$$;
CREATE FUNCTION todo_v3.reminder_json(r todo_v3.reminders) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','reminder','workspaceId',r.workspace_id,'id',r.id,'revision',r.revision::text,'taskId',r.task_id,'when',r.when_value,'enabled',r.enabled)
$$;
CREATE FUNCTION todo_v3.id_array(v jsonb) RETURNS uuid[] LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE item jsonb; a uuid[]:='{}'; x uuid;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v)>100 THEN RAISE EXCEPTION 'invalid entity links';END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(v) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'invalid link identity';END IF;
  x:=(item#>>'{}')::uuid;
  IF item#>>'{}' IS DISTINCT FROM x::text OR x=ANY(a) THEN RAISE EXCEPTION 'duplicate or invalid entity links';END IF;
  a:=array_append(a,x);
 END LOOP;
 RETURN ARRAY(SELECT unnest(a) ORDER BY 1);
END $$;
CREATE FUNCTION todo_v3.valid_rank(v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_typeof(v)='string' AND (v#>>'{}') ~ '^[0-9a-f]{16}$' AND (v#>>'{}') NOT IN('0000000000000000','ffffffffffffffff')
$$;
CREATE FUNCTION todo_v3.valid_execution_period(v jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE a date;b date;
BEGIN
 IF NOT coalesce(todo_v3.exact(v,ARRAY['start','end']),false) OR jsonb_typeof(v->'start') IS DISTINCT FROM 'string' OR jsonb_typeof(v->'end') IS DISTINCT FROM 'string' OR v->>'start' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR v->>'end' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RETURN false;END IF;
 a:=(v->>'start')::date;b:=(v->>'end')::date;
 RETURN a>=DATE '1900-01-01' AND b<=DATE '9998-12-31' AND b-a BETWEEN 0 AND 3659;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN false;
END $$;
ALTER TABLE todo_v3.tasks ADD COLUMN task_period jsonb CHECK(task_period IS NULL OR todo_v3.valid_execution_period(task_period));
CREATE FUNCTION todo_v3.valid_execution_hold(v jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE d date;
BEGIN
 IF NOT coalesce(todo_v3.exact(v,ARRAY['kind','date','reason']),false) OR jsonb_typeof(v->'kind') IS DISTINCT FROM 'string' OR v->>'kind' NOT IN('waiting','snoozed') OR jsonb_typeof(v->'date') IS DISTINCT FROM 'string' OR v->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR jsonb_typeof(v->'reason') IS DISTINCT FROM 'string' OR char_length(v->>'reason')>500 OR (v->>'kind'='waiting' AND v->>'reason' !~ '[^[:space:]]') THEN RETURN false;END IF;
 d:=(v->>'date')::date;
 RETURN d>=DATE '1900-01-01' AND d<=DATE '9998-12-31';
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN false;
END $$;
ALTER TABLE todo_v3.tasks ADD COLUMN execution_hold jsonb CHECK(execution_hold IS NULL OR todo_v3.valid_execution_hold(execution_hold));
ALTER TABLE todo_v3.series ADD COLUMN period_days integer CHECK(period_days BETWEEN 1 AND 3660);
ALTER TABLE todo_v3.templates ADD COLUMN period_days integer CHECK(period_days BETWEEN 1 AND 3660);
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

CREATE FUNCTION todo_v3.inherited_period(days integer,anchor date) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN days BETWEEN 1 AND 3660 AND anchor>=DATE '1900-01-01' AND anchor+days-1<=DATE '9998-12-31' THEN jsonb_build_object('start',anchor,'end',anchor+days-1) ELSE NULL END
$$;

CREATE FUNCTION todo_v3.task_json(r todo_v3.tasks) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','task','id',r.id,'workspaceId',r.workspace_id,'listId',r.list_id,'sectionId',r.section_id,'parentId',r.parent_id,'sortKey',r.sort_key,'start',r.start_value,'deadline',r.deadline_value,'durationMinutes',r.duration_minutes,'points',r.points,'occurrence',CASE WHEN r.series_id IS NULL THEN NULL ELSE jsonb_build_object('seriesId',r.series_id,'day',r.occurrence_day,'ruleRevision',r.rule_revision::text,'mode',r.occurrence_mode,'previousId',r.previous_id,'completedOn',r.occurrence_completed_on) END,
 'tagIds',coalesce((SELECT jsonb_agg(tag_id ORDER BY tag_id) FROM todo_v3.task_tags WHERE workspace_id=r.workspace_id AND task_id=r.id),'[]'::jsonb),
 'dependsOn',coalesce((SELECT jsonb_agg(dependency_id ORDER BY dependency_id) FROM todo_v3.task_dependencies WHERE workspace_id=r.workspace_id AND task_id=r.id),'[]'::jsonb),'revision',r.revision::text,'title',r.title,'notes',r.notes,'priority',r.priority,'status',r.status,'createdAt',todo_v3.iso(r.created_at),'updatedAt',todo_v3.iso(r.updated_at),'completedAt',todo_v3.iso(r.completed_at),'deletedAt',todo_v3.iso(r.deleted_at)) || CASE WHEN r.manual_progress IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('manualProgress',r.manual_progress) END || CASE WHEN r.pending_stage='doing' THEN jsonb_build_object('stage','doing') ELSE '{}'::jsonb END || CASE WHEN r.custom_stage_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('customStage',jsonb_build_object('listId',r.list_id,'id',r.custom_stage_id)) END || CASE WHEN r.plan IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('plan',r.plan) END || CASE WHEN r.task_period IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('taskPeriod',r.task_period) END || CASE WHEN r.execution_hold IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('executionHold',r.execution_hold) END
$$;
CREATE FUNCTION todo_v3.authorize(actor uuid,w uuid,d uuid,g bigint,writing boolean) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM todo_v3.devices v JOIN todo_v3.members m ON m.workspace_id=v.workspace_id AND m.user_id=v.user_id
 WHERE v.workspace_id=w AND v.device_id=d AND v.user_id=actor AND v.generation=g AND NOT v.revoked AND (NOT writing OR m.role IN('owner','editor'))) THEN
  RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';
 END IF;
END $$;
-- All command endpoints require a verified actor supplied by a trusted backend.
-- Never expose these functions directly to an untrusted client with actor input.
ALTER TABLE todo_v3.focus_sessions ADD COLUMN cycle jsonb;
ALTER TABLE todo_v3.habits ADD COLUMN lifecycle jsonb;
ALTER TABLE todo_v3.habits ADD COLUMN rhythm jsonb, ADD COLUMN planning jsonb;
ALTER TABLE todo_v3.habits ADD COLUMN reminder_time text CHECK(reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE todo_v3.focus_sessions ADD COLUMN habit_credit jsonb;
ALTER TABLE todo_v3.focus_sessions ADD CONSTRAINT focus_habit_credit_valid CHECK(habit_credit IS NULL OR (status='finished' AND cycle IS NULL AND jsonb_typeof(habit_credit)='object'));
ALTER TABLE todo_v3.habits ADD COLUMN target_versions jsonb;
ALTER TABLE todo_v3.checkins ADD COLUMN journal jsonb;
ALTER TABLE todo_v3.focus_sessions ADD COLUMN queue_plan jsonb;
ALTER TABLE todo_v3.focus_sessions ADD COLUMN habit_binding jsonb;
CREATE FUNCTION todo_v3.life_json(w uuid,target uuid) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT body FROM (
 SELECT id,jsonb_build_object('kind','habit','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name,'mode',mode,'target',h.target,'unit',unit,'archived',archived)||CASE WHEN lifecycle IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('lifecycle',lifecycle) END||CASE WHEN rhythm IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('rhythm',rhythm) END||CASE WHEN planning IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('planning',planning) END||CASE WHEN reminder_time IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reminderTime',reminder_time) END||CASE WHEN target_versions IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('targetVersions',target_versions) END body FROM todo_v3.habits h WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','checkin','workspaceId',workspace_id,'id',id,'revision',revision::text,'habitId',habit_id,'day',day,'amount',amount)||CASE WHEN target_at_record IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('targetAtRecord',target_at_record,'targetRevision',target_revision::text) END||CASE WHEN journal IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('journal',journal) END FROM todo_v3.checkins WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','focus','workspaceId',workspace_id,'id',id,'revision',revision::text,'taskId',task_id,'ownerDeviceId',owner_device_id,'startedAt',todo_v3.iso(started_at),'endedAt',todo_v3.iso(ended_at),'status',status)||CASE WHEN clock_at IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('clock',jsonb_build_object('pausedAt',todo_v3.iso(paused_at),'pausedMs',paused_ms,'changedAt',todo_v3.iso(clock_at))) END||CASE WHEN target_minutes IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('targetMinutes',target_minutes) END||CASE WHEN cycle IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('cycle',cycle) END||CASE WHEN habit_credit IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('habitCredit',habit_credit) END||CASE WHEN queue_plan IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('queuePlan',queue_plan) END||CASE WHEN habit_binding IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('habitBinding',habit_binding) END FROM todo_v3.focus_sessions WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','series','workspaceId',workspace_id,'id',id,'revision',revision::text,'listId',list_id,'frequency',frequency,'interval',interval_days,'startsOn',starts_on,'endsOn',ends_on,'title',title,'notes',notes,'priority',priority,'archived',archived)||CASE WHEN rule_options IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('options',rule_options) END||CASE WHEN period_days IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('periodDays',period_days) END FROM todo_v3.series WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','reward','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name,'cost',cost,'archived',archived) FROM todo_v3.rewards WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','redemption','workspaceId',workspace_id,'id',id,'revision',revision::text,'rewardId',reward_id,'name',name,'cost',cost,'createdAt',todo_v3.iso(created_at),'refundedAt',todo_v3.iso(refunded_at)) FROM todo_v3.redemptions WHERE workspace_id=w
 ) x WHERE x.id=target
$$;
CREATE FUNCTION todo_v3.life_result(status text,reason text,change jsonb,revision bigint) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_build_object('status',status,'reason',reason,'change',change,'revision',revision::text)
$$;
CREATE FUNCTION todo_v3.wire_id(v jsonb) RETURNS uuid LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE x uuid;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'invalid identity';END IF;
 x:=(v#>>'{}')::uuid;IF v#>>'{}' IS DISTINCT FROM x::text THEN RAISE EXCEPTION 'invalid identity';END IF;RETURN x;
END $$;
CREATE FUNCTION todo_v3.wire_revision(v jsonb) RETURNS bigint LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'string' OR v#>>'{}' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid revision';END IF;
 RETURN (v#>>'{}')::bigint;
END $$;
CREATE FUNCTION todo_v3.wire_int(v jsonb,lo integer,hi integer) RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'number' OR v#>>'{}' !~ '^-?(0|[1-9][0-9]{0,9})$' THEN RAISE EXCEPTION 'invalid integer';END IF;
 n:=(v#>>'{}')::integer;IF n NOT BETWEEN lo AND hi THEN RAISE EXCEPTION 'integer out of range';END IF;RETURN n;
END $$;
CREATE FUNCTION todo_v3.wire_text(v jsonb,max_chars integer,nonblank boolean) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE x text;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'invalid text';END IF;
 x:=v#>>'{}';IF char_length(x)>max_chars OR nonblank AND x !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid text';END IF;RETURN x;
END $$;
CREATE FUNCTION todo_v3.wire_day(v jsonb) RETURNS date LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
 IF NOT coalesce(todo_v3.valid_temporal(jsonb_build_object('kind','date','date',v)),false) THEN RAISE EXCEPTION 'invalid day';END IF;RETURN (v#>>'{}')::date;
END $$;
CREATE FUNCTION todo_v3.wire_instant(v jsonb) RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
 IF NOT coalesce(todo_v3.valid_temporal(jsonb_build_object('kind','instant','timestamp',v)),false) THEN RAISE EXCEPTION 'invalid instant';END IF;RETURN (v#>>'{}')::timestamptz;
END $$;
CREATE FUNCTION todo_v3.valid_series_options(freq text,o jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE v jsonb; m jsonb; n integer; z text;
BEGIN
 IF o IS NULL THEN RETURN freq NOT IN('weekdays','monthly-rule');END IF;
 IF NOT coalesce(todo_v3.exact(o,ARRAY['weekdays','monthlyRule','automatic','miss','timeZone','reset','excludedDays']),false) THEN RETURN false;END IF;
 IF jsonb_typeof(o->'automatic') IS DISTINCT FROM 'boolean' OR jsonb_typeof(o->'miss') IS DISTINCT FROM 'string' OR o->>'miss' NOT IN('keep','skip') OR jsonb_typeof(o->'reset') IS DISTINCT FROM 'string' OR o->>'reset' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RETURN false;END IF;
 z:=todo_v3.wire_text(o->'timeZone',100,true);
 IF (z<>'UTC' AND z !~ '^[A-Za-z_]+(/[A-Za-z0-9_+\-]+)+$') OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=z) THEN RETURN false;END IF;
 IF jsonb_typeof(o->'weekdays') IS DISTINCT FROM 'array' OR jsonb_typeof(o->'excludedDays') IS DISTINCT FROM 'array' THEN RETURN false;END IF;
 IF jsonb_array_length(o->'weekdays')>7 OR jsonb_array_length(o->'excludedDays')>100 THEN RETURN false;END IF;
 IF (freq='weekdays') IS DISTINCT FROM (jsonb_array_length(o->'weekdays')>0) THEN RETURN false;END IF;
 IF (SELECT count(DISTINCT x) FROM jsonb_array_elements(o->'weekdays') x)<>jsonb_array_length(o->'weekdays') OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(o->'excludedDays') x)<>jsonb_array_length(o->'excludedDays') THEN RETURN false;END IF;
 FOR v IN SELECT value FROM jsonb_array_elements(o->'weekdays') LOOP n:=todo_v3.wire_int(v,0,6);END LOOP;
 FOR v IN SELECT value FROM jsonb_array_elements(o->'excludedDays') LOOP PERFORM todo_v3.wire_day(v);END LOOP;
 IF freq='completion' AND (jsonb_array_length(o->'excludedDays')<>0 OR o->>'miss'<>'keep') THEN RETURN false;END IF;
 m:=o->'monthlyRule';
 IF freq<>'monthly-rule' THEN RETURN m='null'::jsonb;END IF;
 IF coalesce(todo_v3.exact(m,ARRAY['mode','ordinal']),false) AND m->>'mode'='last-day' THEN n:=todo_v3.wire_int(m->'ordinal',1,31);RETURN true;END IF;
 IF coalesce(todo_v3.exact(m,ARRAY['mode','ordinal','weekday']),false) AND m->>'mode'='weekday' THEN n:=todo_v3.wire_int(m->'ordinal',1,5);n:=todo_v3.wire_int(m->'weekday',0,6);RETURN true;END IF;
 RETURN false;
EXCEPTION WHEN data_exception OR raise_exception THEN RETURN false;
END $$;
ALTER TABLE todo_v3.series ADD CHECK(coalesce(todo_v3.valid_series_options(frequency,rule_options),false));
ALTER TABLE todo_v3.series ADD CHECK((coalesce((rule_options->>'automatic')::boolean,false))=(auto_next_day IS NOT NULL));
CREATE INDEX series_auto_schedule ON todo_v3.series(workspace_id,auto_checked_at NULLS FIRST,id) WHERE auto_next_day IS NOT NULL AND NOT archived;
CREATE FUNCTION todo_v3.occurs_on(freq text,n integer,start_day date,end_day date,day date,o jsonb DEFAULT NULL) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT day>=start_day AND (end_day IS NULL OR day<=end_day) AND NOT coalesce((o->'excludedDays') @> jsonb_build_array(day),false) AND CASE freq
 WHEN 'completion' THEN day=start_day
 WHEN 'daily' THEN (day-start_day)%n=0
 WHEN 'weekly' THEN (day-start_day)%(7*n)=0
 WHEN 'workdays' THEN ((day-start_day+extract(isodow FROM start_day)::int-1)/7)%n=0 AND extract(isodow FROM day) BETWEEN 1 AND 5
 WHEN 'weekdays' THEN ((day-start_day+extract(isodow FROM start_day)::int-1)/7)%n=0 AND (o->'weekdays') @> jsonb_build_array(extract(dow FROM day)::int)
 WHEN 'monthly' THEN ((extract(year FROM day)::int-extract(year FROM start_day)::int)*12+extract(month FROM day)::int-extract(month FROM start_day)::int)%n=0 AND extract(day FROM day)=least(extract(day FROM start_day),extract(day FROM (date_trunc('month',day::timestamp)+interval '1 month - 1 day')))
 WHEN 'monthly-rule' THEN ((extract(year FROM day)::int-extract(year FROM start_day)::int)*12+extract(month FROM day)::int-extract(month FROM start_day)::int)%n=0 AND extract(day FROM day)=CASE o->'monthlyRule'->>'mode'
 WHEN 'last-day' THEN extract(day FROM (date_trunc('month',day::timestamp)+interval '1 month - 1 day'))-(o->'monthlyRule'->>'ordinal')::int+1
 WHEN 'weekday' THEN 1+((o->'monthlyRule'->>'weekday')::int-extract(dow FROM date_trunc('month',day::timestamp))::int+7)%7+((o->'monthlyRule'->>'ordinal')::int-1)*7 END
 ELSE false END
$$;
-- This is an internal command executor, called only by push after the
-- workspace lock, verified actor/device, receipt lookup and causal check.
CREATE FUNCTION todo_v3.valid_focus_cycle_config(c jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF NOT coalesce(todo_v3.exact(c,ARRAY['focusMinutes','shortBreakMinutes','longBreakMinutes','longEvery','rounds']),false) THEN RETURN false;END IF;
 PERFORM todo_v3.wire_int(c->'focusMinutes',1,180);PERFORM todo_v3.wire_int(c->'shortBreakMinutes',1,60);PERFORM todo_v3.wire_int(c->'longBreakMinutes',1,180);PERFORM todo_v3.wire_int(c->'longEvery',2,10);PERFORM todo_v3.wire_int(c->'rounds',1,20);
 RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
CREATE FUNCTION todo_v3.focus_cycle_target(c jsonb) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN c->>'phase'='focus' THEN (c->>'focusMinutes')::int WHEN (c->>'round')::int%(c->>'longEvery')::int=0 THEN (c->>'longBreakMinutes')::int ELSE (c->>'shortBreakMinutes')::int END
$$;
CREATE FUNCTION todo_v3.valid_focus_cycle(c jsonb,target integer) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE cycle_round integer;cycle_rounds integer;
BEGIN
 IF NOT coalesce(todo_v3.exact(c,ARRAY['focusMinutes','shortBreakMinutes','longBreakMinutes','longEvery','rounds','phase','round']),false) OR NOT todo_v3.valid_focus_cycle_config(c-'phase'-'round') THEN RETURN false;END IF;
 cycle_rounds:=(c->>'rounds')::int;cycle_round:=todo_v3.wire_int(c->'round',1,cycle_rounds);
 RETURN coalesce(jsonb_typeof(c->'phase')='string' AND (c->>'phase'='focus' OR c->>'phase'='break' AND cycle_round<cycle_rounds) AND target=todo_v3.focus_cycle_target(c),false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
ALTER TABLE todo_v3.focus_sessions ADD CONSTRAINT focus_cycle_valid CHECK(cycle IS NULL OR todo_v3.valid_focus_cycle(cycle,target_minutes));
CREATE FUNCTION todo_v3.valid_habit_lifecycle(v jsonb,archived boolean) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE r jsonb; previous date; current_day date;
BEGIN
 IF NOT coalesce(todo_v3.exact(v,ARRAY['initial','changes']),false) OR jsonb_typeof(v->'initial') IS DISTINCT FROM 'string' OR v->>'initial' NOT IN('active','archived') OR jsonb_typeof(v->'changes') IS DISTINCT FROM 'array' OR jsonb_array_length(v->'changes') NOT BETWEEN 1 AND 366 THEN RETURN false;END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(v->'changes') LOOP
  IF NOT coalesce(todo_v3.exact(r,ARRAY['from','status']),false) OR jsonb_typeof(r->'status') IS DISTINCT FROM 'string' OR r->>'status' NOT IN('active','paused','archived') THEN RETURN false;END IF;
  current_day:=todo_v3.wire_day(r->'from');IF previous IS NOT NULL AND current_day<=previous THEN RETURN false;END IF;previous:=current_day;
 END LOOP;
 RETURN coalesce(((v->'changes'->-1->>'status')='archived')=archived,false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
CREATE FUNCTION todo_v3.habit_status(v jsonb,archived boolean,day_value date DEFAULT NULL) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN v IS NULL THEN CASE WHEN archived THEN 'archived' ELSE 'active' END ELSE coalesce((SELECT value->>'status' FROM jsonb_array_elements(v->'changes') WITH ORDINALITY AS x(value,n) WHERE day_value IS NULL OR (value->>'from')::date<=day_value ORDER BY n DESC LIMIT 1),v->>'initial') END
$$;
ALTER TABLE todo_v3.habits ADD CONSTRAINT habit_lifecycle_valid CHECK(lifecycle IS NULL OR todo_v3.valid_habit_lifecycle(lifecycle,archived));
CREATE FUNCTION todo_v3.valid_habit_versions(v jsonb,rhythm boolean) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE r jsonb; previous date; current_day date; wd jsonb; goal_value integer; days_count integer;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v) NOT BETWEEN 1 AND 366 THEN RETURN false;END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(v) LOOP
  IF NOT coalesce(todo_v3.exact(r,CASE WHEN rhythm THEN ARRAY['from','days','goal'] ELSE ARRAY['from','days','enabled'] END),false) OR jsonb_typeof(r->'days') IS DISTINCT FROM 'array' THEN RETURN false;END IF;
  current_day:=todo_v3.wire_day(r->'from');IF previous IS NOT NULL AND (current_day<=previous OR rhythm AND extract(isodow FROM current_day)<>1) THEN RETURN false;END IF;previous:=current_day;
  days_count:=jsonb_array_length(r->'days');IF days_count NOT BETWEEN 1 AND 7 OR (SELECT count(DISTINCT value) FROM jsonb_array_elements(r->'days'))<>days_count THEN RETURN false;END IF;
  FOR wd IN SELECT value FROM jsonb_array_elements(r->'days') LOOP PERFORM todo_v3.wire_int(wd,0,6);END LOOP;
  IF rhythm THEN goal_value:=todo_v3.wire_int(r->'goal',1,days_count);ELSIF jsonb_typeof(r->'enabled') IS DISTINCT FROM 'boolean' THEN RETURN false;END IF;
 END LOOP;RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
ALTER TABLE todo_v3.habits ADD CONSTRAINT habit_rhythm_valid CHECK(rhythm IS NULL OR todo_v3.valid_habit_versions(rhythm,true)), ADD CONSTRAINT habit_planning_valid CHECK(planning IS NULL OR todo_v3.valid_habit_versions(planning,false));
CREATE FUNCTION todo_v3.valid_habit_targets(v jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE r jsonb; prior date; current_day date;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v) NOT BETWEEN 1 AND 366 THEN RETURN false;END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(v) LOOP
  IF NOT coalesce(todo_v3.exact(r,ARRAY['from','target']),false) THEN RETURN false;END IF;
  current_day:=todo_v3.wire_day(r->'from');PERFORM todo_v3.wire_int(r->'target',1,1000000000);
  IF prior IS NOT NULL AND current_day<=prior THEN RETURN false;END IF;prior:=current_day;
 END LOOP;RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
CREATE FUNCTION todo_v3.habit_target_at(v jsonb,baseline integer,day_value date) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce((SELECT (value->>'target')::int FROM jsonb_array_elements(v) WITH ORDINALITY AS x(value,n) WHERE (value->>'from')::date<=day_value ORDER BY n DESC LIMIT 1),baseline)
$$;
ALTER TABLE todo_v3.habits ADD CONSTRAINT habit_targets_valid CHECK(target_versions IS NULL OR mode='quantity' AND todo_v3.valid_habit_targets(target_versions));
CREATE FUNCTION todo_v3.habit_journal_append(j jsonb,base_value integer,rev_value bigint,kind_value text,delta_value integer,source_value text DEFAULT NULL) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_build_object('base',coalesce(j->'base',to_jsonb(base_value)),'entries',coalesce(j->'entries','[]'::jsonb)||jsonb_build_array(jsonb_build_object('revision',rev_value::text,'kind',kind_value,'delta',delta_value)||CASE WHEN source_value IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('source',source_value) END))
$$;
CREATE FUNCTION todo_v3.valid_habit_journal(j jsonb,total_value integer,rev_value bigint) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE e jsonb; k text; rev bigint; prior_rev bigint; delta_value bigint; running_total bigint; manual jsonb:='{}'; focus_seen jsonb:='{}'; source_value text; old_value integer;
BEGIN
 IF NOT coalesce(todo_v3.exact(j,ARRAY['base','entries']),false) OR jsonb_typeof(j->'entries') IS DISTINCT FROM 'array' OR jsonb_array_length(j->'entries') NOT BETWEEN 1 AND 256 THEN RETURN false;END IF;
 running_total:=todo_v3.wire_int(j->'base',0,1000000000);
 FOR e IN SELECT value FROM jsonb_array_elements(j->'entries') LOOP
  k:=e->>'kind';
  IF k IS NULL OR k NOT IN('manual','correction','focus','adjust') OR NOT coalesce(todo_v3.exact(e,ARRAY['revision','kind','delta']||CASE WHEN k IN('focus','adjust') THEN ARRAY['source'] ELSE '{}'::text[] END),false) THEN RETURN false;END IF;
  rev:=todo_v3.wire_revision(e->'revision');delta_value:=todo_v3.wire_int(e->'delta',-1000000000,1000000000);
  IF (prior_rev IS NOT NULL AND rev<>prior_rev+1) OR (prior_rev IS NULL AND rev=1 AND running_total<>0) THEN RETURN false;END IF;prior_rev:=rev;
  source_value:=e->>'source';
  IF k='manual' THEN IF delta_value<=0 THEN RETURN false;END IF;manual:=manual||jsonb_build_object(rev::text,delta_value);
  ELSIF k='focus' THEN PERFORM todo_v3.wire_id(e->'source');IF delta_value NOT BETWEEN 1 AND 1440 OR focus_seen?source_value THEN RETURN false;END IF;focus_seen:=focus_seen||jsonb_build_object(source_value,true);
  ELSIF k='adjust' THEN PERFORM todo_v3.wire_revision(e->'source');old_value:=(manual->>source_value)::int;IF old_value IS NULL OR old_value<=0 OR delta_value=0 OR old_value+delta_value NOT BETWEEN 0 AND 1000000000 THEN RETURN false;END IF;manual:=manual||jsonb_build_object(source_value,old_value+delta_value);
  ELSIF delta_value=0 AND rev<>1 THEN RETURN false;
  END IF;
  running_total:=running_total+delta_value;IF running_total NOT BETWEEN 0 AND 1000000000 THEN RETURN false;END IF;
 END LOOP;
 RETURN running_total=total_value AND prior_rev=rev_value;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
ALTER TABLE todo_v3.checkins ADD CONSTRAINT checkin_journal_valid CHECK(journal IS NULL OR mode='quantity' AND todo_v3.valid_habit_journal(journal,amount,revision));
CREATE FUNCTION todo_v3.valid_focus_queue_plan(q jsonb,rounds integer) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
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
CREATE FUNCTION todo_v3.focus_queue_task_ready(w uuid,m jsonb) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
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
ALTER TABLE todo_v3.focus_sessions ADD CONSTRAINT focus_queue_plan_valid CHECK(queue_plan IS NULL OR (cycle IS NOT NULL AND todo_v3.valid_focus_queue_plan(queue_plan,(cycle->>'rounds')::int) AND task_id IS NOT NULL AND task_id=(queue_plan->'members'->((cycle->>'round')::int-1)->>'taskId')::uuid AND ((id=(queue_plan->>'sessionId')::uuid)=(cycle->>'phase'='focus' AND (cycle->>'round')::int=1))));
ALTER TABLE todo_v3.focus_sessions DROP CONSTRAINT focus_habit_credit_valid;
ALTER TABLE todo_v3.focus_sessions ADD CONSTRAINT focus_habit_credit_valid CHECK(habit_credit IS NULL OR (status='finished' AND (cycle IS NULL OR cycle->>'phase'='focus' AND habit_binding IS NOT NULL) AND jsonb_typeof(habit_credit)='object'));
ALTER TABLE todo_v3.focus_sessions ADD CONSTRAINT focus_habit_binding_valid CHECK(habit_binding IS NULL OR coalesce((jsonb_typeof(habit_binding)='object' AND todo_v3.exact(habit_binding,ARRAY['habitId','day']) AND jsonb_typeof(habit_binding->'habitId')='string' AND jsonb_typeof(habit_binding->'day')='string' AND (habit_binding->>'habitId')~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND (habit_binding->>'day')~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND (habit_binding->>'habitId')::uuid<>id AND (habit_binding->>'day')::date BETWEEN (started_at AT TIME ZONE 'UTC')::date-1 AND (started_at AT TIME ZONE 'UTC')::date+1 AND (habit_credit IS NULL OR habit_credit->>'habitId'=habit_binding->>'habitId' AND habit_credit->>'day'=habit_binding->>'day')),false));
CREATE FUNCTION todo_v3.life_apply(w uuid,d uuid,c jsonb,now_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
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

CREATE FUNCTION todo_v3.calendar_range(a jsonb,b jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE k text;
BEGIN
 IF NOT coalesce(todo_v3.valid_temporal(a),false) OR NOT coalesce(todo_v3.valid_temporal(b),false) OR jsonb_typeof(a) IS DISTINCT FROM 'object' OR jsonb_typeof(b) IS DISTINCT FROM 'object' OR a->>'kind' IS DISTINCT FROM b->>'kind' THEN RETURN false;END IF;
 k:=a->>'kind';
 RETURN CASE k WHEN 'date' THEN a->>'date'<b->>'date' WHEN 'floating' THEN a->>'dateTime'<b->>'dateTime' ELSE a->>'timestamp'<b->>'timestamp' END;
END $$;
ALTER TABLE todo_v3.calendar_events ADD CHECK(coalesce(todo_v3.calendar_range(start_value,end_value),false));
CREATE FUNCTION todo_v3.valid_options(v jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'array' THEN RETURN false;END IF;
 RETURN jsonb_array_length(v)<=30 AND (SELECT count(DISTINCT x)=count(*) AND coalesce(bool_and(jsonb_typeof(x)='string' AND char_length(x#>>'{}') BETWEEN 1 AND 60 AND x#>>'{}' ~ '[^[:space:]]' AND x#>>'{}' !~ '^[[:space:]]|[[:space:]]$'),true) FROM jsonb_array_elements(v) x);
END $$;
ALTER TABLE todo_v3.field_definitions ADD CHECK(todo_v3.valid_options(options) AND ((field_type IN('select','multi'))=(jsonb_array_length(options)>0)));
CREATE FUNCTION todo_v3.valid_field_value(k text,opts jsonb,v jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
 IF v='null'::jsonb THEN RETURN true;END IF;
 CASE k
 WHEN 'text' THEN RETURN jsonb_typeof(v)='string' AND char_length(v#>>'{}') BETWEEN 1 AND 500 AND v#>>'{}' ~ '[^[:space:]]';
 WHEN 'number' THEN RETURN CASE WHEN jsonb_typeof(v)='number' THEN abs((v#>>'{}')::numeric)<=1000000000000 ELSE false END;
 WHEN 'date' THEN RETURN todo_v3.valid_temporal(jsonb_build_object('kind','date','date',v));
 WHEN 'boolean' THEN RETURN jsonb_typeof(v)='boolean';
 WHEN 'select' THEN RETURN jsonb_typeof(v)='string' AND opts @> jsonb_build_array(v);
 WHEN 'multi' THEN RETURN todo_v3.valid_options(v) AND v<>'[]'::jsonb AND opts @> v;
 WHEN 'url' THEN RETURN jsonb_typeof(v)='string' AND char_length(v#>>'{}')<=2048 AND position(chr(92) IN (v#>>'{}'))=0 AND v#>>'{}' ~ '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:]]*)?$';
 ELSE RETURN false;
 END CASE;
END $$;
CREATE FUNCTION todo_v3.extension_json(w uuid,target uuid) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT body FROM (
 SELECT id,jsonb_build_object('kind','calendar','id',id,'workspaceId',workspace_id,'revision',revision::text,'title',title,'start',start_value,'end',end_value,'archived',archived) body FROM todo_v3.calendar_events WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','template','id',id,'workspaceId',workspace_id,'revision',revision::text,'name',name,'listId',list_id,'title',title,'notes',notes,'priority',priority,'durationMinutes',duration_minutes,'points',points,'archived',archived)||CASE WHEN period_days IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('periodDays',period_days) END||CASE WHEN content IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('content',content) END FROM todo_v3.templates WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','field','id',id,'workspaceId',workspace_id,'revision',revision::text,'listId',list_id,'name',name,'fieldType',field_type,'options',options,'archived',archived) FROM todo_v3.field_definitions WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','field-value','id',id,'workspaceId',workspace_id,'revision',revision::text,'taskId',task_id,'fieldId',field_id,'value',value) FROM todo_v3.field_values WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','smart-list','id',id,'workspaceId',workspace_id,'revision',revision::text,'name',name,'archived',archived,'filter',jsonb_build_object('view',view_name,'text',search_text,'priority',priority,'listId',list_id,'tagId',tag_id)) FROM todo_v3.smart_lists WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','attachment','id',id,'workspaceId',workspace_id,'revision',revision::text,'taskId',task_id,'name',name,'size',size_bytes,'sha256',sha256,'archived',archived) FROM todo_v3.attachment_manifests WHERE workspace_id=w
 ) x WHERE x.id=target
$$;
CREATE FUNCTION todo_v3.extension_apply(w uuid,c jsonb,now_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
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

CREATE FUNCTION todo_v3.valid_status_config(v jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE item jsonb; ids text[]:='{}'; names text[]:='{}'; n text; k text;
BEGIN
 IF NOT coalesce(todo_v3.exact(v,ARRAY['rows','defaultId']),false) OR jsonb_typeof(v->'rows') IS DISTINCT FROM 'array' THEN RETURN false;END IF;
 IF jsonb_array_length(v->'rows')>12 THEN RETURN false;END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(v->'rows') LOOP
  IF NOT coalesce(todo_v3.exact(item,ARRAY['id','name','stage','color']),false) OR jsonb_typeof(item->'id') IS DISTINCT FROM 'string' OR jsonb_typeof(item->'name') IS DISTINCT FROM 'string' OR jsonb_typeof(item->'stage') IS DISTINCT FROM 'string' OR jsonb_typeof(item->'color') IS DISTINCT FROM 'string' THEN RETURN false;END IF;
  n:=item->>'name';k:=item->>'id';
  IF k !~ '^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR k=ANY(ids) OR n=ANY(names) OR char_length(n) NOT BETWEEN 1 AND 30 OR n<>btrim(n,U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') OR n IN('待处理','进行中','已完成','完成') OR item->>'stage' NOT IN('todo','doing') OR item->>'color' NOT IN('#778396','#6784da','#9279bb','#c18f48','#47a58d','#c46f78') THEN RETURN false;END IF;
  ids:=array_append(ids,k);names:=array_append(names,n);
 END LOOP;
 RETURN v->'defaultId'='null'::jsonb OR (jsonb_typeof(v->'defaultId')='string' AND EXISTS(SELECT 1 FROM jsonb_array_elements(v->'rows') x WHERE x->>'id'=v->>'defaultId' AND x->>'stage'='todo'));
END $$;
CREATE FUNCTION todo_v3.valid_task_plan(v jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE item jsonb; ids uuid[]:='{}'; k uuid;
BEGIN
 IF NOT coalesce(todo_v3.exact(v,ARRAY['minutes','segments','locked']),false) OR jsonb_typeof(v->'locked') IS DISTINCT FROM 'boolean' OR jsonb_typeof(v->'segments') IS DISTINCT FROM 'array' THEN RETURN false;END IF;
 IF jsonb_array_length(v->'segments')>30 THEN RETURN false;END IF;
 IF v->'minutes'='null'::jsonb THEN IF v->'locked'='true'::jsonb THEN RETURN false;END IF;
 ELSE PERFORM todo_v3.wire_int(v->'minutes',1,1440);END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(v->'segments') LOOP
  IF NOT coalesce(todo_v3.exact(item,ARRAY['id','dateTime','minutes']),false) OR NOT coalesce(todo_v3.valid_temporal(jsonb_build_object('kind','floating','dateTime',item->'dateTime')),false) THEN RETURN false;END IF;
  k:=todo_v3.wire_id(item->'id');IF k=ANY(ids) THEN RETURN false;END IF;ids:=array_append(ids,k);
  PERFORM todo_v3.wire_int(item->'minutes',1,1440);
 END LOOP;
 RETURN true;
END $$;
CREATE FUNCTION todo_v3.push(actor uuid,op jsonb,internal_member boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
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
  IF NOT todo_v3.exact(c,CASE WHEN typ='reminder.create' THEN ARRAY['type','id','taskId','when'] ELSE ARRAY['type','id','baseRevision','when','enabled'] END) OR NOT coalesce(todo_v3.valid_reminder_when(c->'when'),false) THEN RAISE EXCEPTION 'invalid reminder';END IF;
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
   IF NOT coalesce(todo_v3.exact(p,ARRAY['durationMinutes','points','startDate']||CASE WHEN p?'sectionId' THEN ARRAY['sectionId'] ELSE '{}'::text[] END||CASE WHEN p?'start' THEN ARRAY['start'] ELSE '{}'::text[] END||CASE WHEN p?'tagIds' THEN ARRAY['tagIds'] ELSE '{}'::text[] END||CASE WHEN p?'dependsOn' THEN ARRAY['dependsOn'] ELSE '{}'::text[] END||CASE WHEN p?'deadlineDate' THEN ARRAY['deadlineDate'] ELSE '{}'::text[] END),false) THEN RAISE EXCEPTION 'invalid initial task attributes';END IF;
   PERFORM todo_v3.wire_int(p->'durationMinutes',1,10080);PERFORM todo_v3.wire_int(p->'points',-99999,99999);
   IF p->'startDate'<>'null'::jsonb THEN PERFORM todo_v3.wire_day(p->'startDate');END IF;
   IF p?'deadlineDate' THEN PERFORM todo_v3.wire_day(p->'deadlineDate');END IF;
   IF p?'start' AND (p->'startDate' IS DISTINCT FROM 'null'::jsonb OR jsonb_typeof(p->'start') IS DISTINCT FROM 'object' OR NOT coalesce(todo_v3.valid_temporal(p->'start'),false)) THEN RAISE EXCEPTION 'invalid initial start';END IF;
  END IF;
  tag_ids:=todo_v3.id_array(coalesce(p->'tagIds','[]'::jsonb));
  dependency_ids:=todo_v3.id_array(coalesce(p->'dependsOn','[]'::jsonb));
  IF target=ANY(dependency_ids) THEN RAISE EXCEPTION 'invalid initial dependencies';END IF;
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
  ELSIF EXISTS(SELECT 1 FROM unnest(dependency_ids) x WHERE NOT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=x AND t.status<>'deleted')) THEN status:='rejected';reason:='task-link-not-active';
  ELSIF par IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.tasks parent_task WHERE parent_task.workspace_id=w AND parent_task.id=par AND parent_task.list_id=parent_list AND parent_task.status='pending' AND parent_task.revision=member_rev) THEN status:='conflict';reason:='parent-conflict';
  ELSE
   IF par IS NOT NULL THEN SELECT parent_task.section_id INTO sec FROM todo_v3.tasks parent_task WHERE parent_task.workspace_id=w AND parent_task.id=par;END IF;
   INSERT INTO todo_v3.entity_ids VALUES(w,target,'task');
   INSERT INTO todo_v3.tasks(workspace_id,id,list_id,section_id,parent_id,title,notes,priority,status,created_at,updated_at,duration_minutes,points,start_value,deadline_value) VALUES(w,target,parent_list,sec,par,c->>'title',c->>'notes',(c->>'priority')::smallint,'pending',now_at,now_at,coalesce((p->>'durationMinutes')::int,30),coalesce((p->>'points')::int,0),coalesce(p->'start',CASE WHEN p->>'startDate' IS NULL THEN 'null'::jsonb ELSE jsonb_build_object('kind','date','date',p->>'startDate') END),CASE WHEN p?'deadlineDate' THEN jsonb_build_object('kind','date','date',p->>'deadlineDate') ELSE 'null'::jsonb END) RETURNING * INTO r;
   INSERT INTO todo_v3.task_tags SELECT w,target,unnest(tag_ids); INSERT INTO todo_v3.task_dependencies SELECT w,target,unnest(dependency_ids);change:=todo_v3.task_json(r);
  END IF;
 ELSIF typ IN('task.patch','task.edit','task.undoEdit','task.complete','task.delete','task.restore','task.reopen','task.organize','task.schedule') THEN
  IF jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid base revision'; END IF;
  br:=(c->>'baseRevision')::bigint;
  IF typ='task.patch' THEN
   p:=c->'patch';
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','patch']) OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR p='{}'::jsonb OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN('title','notes','priority','start','deadline','durationMinutes','points','manualProgress','taskPeriod','executionHold')) THEN RAISE EXCEPTION 'invalid task patch' USING ERRCODE='22023';END IF;
   IF p?'title' THEN PERFORM todo_v3.wire_text(p->'title',1000,true);END IF;
   IF p?'notes' THEN PERFORM todo_v3.wire_text(p->'notes',100000,false);END IF;
   IF p?'priority' THEN PERFORM todo_v3.wire_int(p->'priority',0,3);END IF;
   IF p?'points' THEN PERFORM todo_v3.wire_int(p->'points',-99999,99999);END IF;
   IF p?'manualProgress' AND p->'manualProgress'<>'null'::jsonb THEN PERFORM todo_v3.wire_int(p->'manualProgress',0,100);END IF;
   IF p?'executionHold' AND p->'executionHold'<>'null'::jsonb AND NOT coalesce(todo_v3.valid_execution_hold(p->'executionHold'),false) THEN RAISE EXCEPTION 'invalid execution hold' USING ERRCODE='22023';END IF;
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
  ELSIF typ='task.patch' AND (p?'manualProgress' OR p?'taskPeriod' OR p?'executionHold') AND r.status<>'pending' THEN status:='conflict';reason:='lifecycle-conflict';
  ELSE
   now_at:=greatest(now_at,r.updated_at);
   IF typ='task.patch' THEN
    -- Strict revision CAS for every included attribute. A single UPDATE,
    -- one revision and one commit; JSON null explicitly clears a time.
    IF (coalesce(p->>'title',r.title),coalesce(p->>'notes',r.notes),coalesce((p->>'priority')::smallint,r.priority),coalesce(p->'start',r.start_value),coalesce(p->'deadline',r.deadline_value),coalesce((p->>'durationMinutes')::integer,r.duration_minutes),coalesce((p->>'points')::integer,r.points),CASE WHEN p?'manualProgress' THEN (p->>'manualProgress')::integer ELSE r.manual_progress END,CASE WHEN p?'taskPeriod' THEN nullif(p->'taskPeriod','null'::jsonb) ELSE r.task_period END,CASE WHEN p?'executionHold' THEN nullif(p->'executionHold','null'::jsonb) ELSE r.execution_hold END) IS DISTINCT FROM (r.title,r.notes,r.priority,r.start_value,r.deadline_value,r.duration_minutes,r.points,r.manual_progress,r.task_period,r.execution_hold) THEN
     UPDATE todo_v3.tasks SET
      title_rev=CASE WHEN p?'title' AND p->>'title' IS DISTINCT FROM r.title THEN revision+1 ELSE title_rev END,
      notes_rev=CASE WHEN p?'notes' AND p->>'notes' IS DISTINCT FROM r.notes THEN revision+1 ELSE notes_rev END,
      priority_rev=CASE WHEN p?'priority' AND (p->>'priority')::smallint IS DISTINCT FROM r.priority THEN revision+1 ELSE priority_rev END,
      title=coalesce(p->>'title',r.title),notes=coalesce(p->>'notes',r.notes),priority=coalesce((p->>'priority')::smallint,r.priority),
      start_value=coalesce(p->'start',r.start_value),deadline_value=coalesce(p->'deadline',r.deadline_value),duration_minutes=coalesce((p->>'durationMinutes')::integer,r.duration_minutes),points=coalesce((p->>'points')::integer,r.points),
      manual_progress=CASE WHEN p?'manualProgress' THEN (p->>'manualProgress')::integer ELSE r.manual_progress END,
      execution_hold=CASE WHEN p?'executionHold' THEN nullif(p->'executionHold','null'::jsonb) ELSE r.execution_hold END,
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
CREATE FUNCTION todo_v3.bootstrap(actor uuid,w uuid,d uuid,g bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint; rows jsonb;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 SELECT coalesce(jsonb_agg(body ORDER BY id),'[]'::jsonb) INTO rows FROM (
 SELECT id,todo_v3.list_json(l) body FROM todo_v3.lists l WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.task_json(t) FROM todo_v3.tasks t WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','task-tombstone','workspaceId',w,'id',id,'revision',revision::text) FROM todo_v3.task_tombstones WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind',kind||'-tombstone','workspaceId',w,'id',id,'revision',revision::text) FROM todo_v3.child_tombstones WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.catalog_json(w,id) FROM todo_v3.entity_ids WHERE workspace_id=w AND kind IN('folder','tag','section') AND NOT EXISTS(SELECT 1 FROM todo_v3.child_tombstones c WHERE c.workspace_id=w AND c.id=entity_ids.id)
 UNION ALL SELECT id,todo_v3.checklist_json(ck) FROM todo_v3.checklist_items ck WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.reminder_json(rem) FROM todo_v3.reminders rem WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.life_json(w,id) FROM todo_v3.entity_ids WHERE workspace_id=w AND kind IN('habit','checkin','focus','series','reward','redemption')
 UNION ALL SELECT id,todo_v3.extension_json(w,id) FROM todo_v3.entity_ids WHERE workspace_id=w AND kind IN('calendar','template','field','field-value','attachment','smart-list') AND NOT EXISTS(SELECT 1 FROM todo_v3.child_tombstones c WHERE c.workspace_id=w AND c.id=entity_ids.id)) q;
 RETURN jsonb_build_object('workspaceId',w,'cursor',h::text,'rows',rows);
END $$;
CREATE FUNCTION todo_v3.entity_json(w uuid,target uuid,k text) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE body jsonb;
BEGIN
 CASE k
 WHEN 'list' THEN SELECT todo_v3.list_json(l) INTO body FROM todo_v3.lists l WHERE l.workspace_id=w AND l.id=target;
 WHEN 'task' THEN
  SELECT todo_v3.task_json(t) INTO body FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=target;
  IF body IS NULL THEN SELECT jsonb_build_object('kind','task-tombstone','workspaceId',w,'id',id,'revision',revision::text) INTO body FROM todo_v3.task_tombstones WHERE workspace_id=w AND id=target;END IF;
 WHEN 'checklist' THEN SELECT todo_v3.checklist_json(c) INTO body FROM todo_v3.checklist_items c WHERE c.workspace_id=w AND c.id=target;
 WHEN 'reminder' THEN SELECT todo_v3.reminder_json(r) INTO body FROM todo_v3.reminders r WHERE r.workspace_id=w AND r.id=target;
 ELSE
  IF k IN('folder','tag','section') THEN body:=todo_v3.catalog_json(w,target);
  ELSIF k IN('habit','checkin','focus','series','reward','redemption') THEN body:=todo_v3.life_json(w,target);
  ELSIF k IN('calendar','template','field','field-value','attachment','smart-list') THEN body:=todo_v3.extension_json(w,target);
  ELSE RAISE EXCEPTION 'unknown entity kind';END IF;
 END CASE;
 IF body IS NULL THEN SELECT jsonb_build_object('kind',kind||'-tombstone','workspaceId',w,'id',id,'revision',revision::text) INTO body FROM todo_v3.child_tombstones WHERE workspace_id=w AND id=target AND kind=k;END IF;
 IF body IS NULL THEN RAISE EXCEPTION 'entity registry mismatch';END IF;
 RETURN body;
END $$;
CREATE FUNCTION todo_v3.bootstrap_page(actor uuid,w uuid,d uuid,g bigint,expected bigint,after_id uuid,page_size integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint; rows jsonb; more boolean; next_id uuid;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 OR (expected IS NULL)<>(after_id IS NULL) OR expected<0 OR expected>h THEN RAISE EXCEPTION 'invalid bootstrap page';END IF;
 IF expected IS NOT NULL AND expected<>h THEN RETURN jsonb_build_object('status','restart','workspaceId',w,'cursor',h::text);END IF;
 IF after_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=after_id) THEN RAISE EXCEPTION 'invalid bootstrap anchor';END IF;
 WITH selected AS MATERIALIZED (
  SELECT id,kind FROM todo_v3.entity_ids WHERE workspace_id=w AND (after_id IS NULL OR id>after_id) ORDER BY id LIMIT page_size+1
 ), page AS MATERIALIZED (
  SELECT id,todo_v3.entity_json(w,id,kind) body FROM selected ORDER BY id LIMIT page_size
 )
 SELECT coalesce(jsonb_agg(body ORDER BY id),'[]'::jsonb),(SELECT count(*)>page_size FROM selected),(SELECT id FROM page ORDER BY id DESC LIMIT 1) INTO rows,more,next_id FROM page;
 RETURN jsonb_build_object('status','ok','workspaceId',w,'cursor',h::text,'rows',rows,'next',CASE WHEN more THEN next_id ELSE NULL END);
END $$;
-- Automatic scheduling is a bounded authoritative maintenance command.
-- Clients never submit a clock, a target series or a generated task ID.
-- The existing workspace lock fences both manual generation and revocation.
CREATE FUNCTION todo_v3.effective_series_day(now_at timestamptz,o jsonb) RETURNS date LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT ((now_at AT TIME ZONE (o->>'timeZone'))-((o->>'reset')::time-TIME '00:00'))::date
$$;
CREATE FUNCTION todo_v3.schedule_due(actor uuid,w uuid,d uuid,g bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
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

CREATE FUNCTION todo_v3.pull(actor uuid,w uuid,d uuid,g bigint,after_cursor bigint,page_size integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;f bigint; frames jsonb;
BEGIN
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF after_cursor IS NULL OR after_cursor<0 OR after_cursor>h OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid pull'; END IF;
 IF after_cursor<f THEN RETURN jsonb_build_object('status','reset-required','head',h::text);END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('workspaceId',w,'from',(cursor-1)::text,'to',cursor::text,'changes',changes) ORDER BY cursor),'[]'::jsonb) INTO frames FROM (SELECT cursor,changes FROM todo_v3.commits WHERE workspace_id=w AND cursor>after_cursor ORDER BY cursor LIMIT page_size) p;
 RETURN jsonb_build_object('status','ok','head',h::text,'commits',frames);
END $$;
-- Idempotent registration. A supplied workspace ID grants no membership.
CREATE FUNCTION todo_v3.handshake(actor uuid,w uuid,d uuid,create_workspace boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE inserted integer;list_id uuid;existing todo_v3.devices%ROWTYPE;g bigint;
BEGIN
 IF actor IS NULL OR w IS NULL OR d IS NULL OR create_workspace IS NULL THEN RAISE EXCEPTION 'invalid handshake' USING ERRCODE='22023';END IF;
 IF create_workspace THEN
  INSERT INTO todo_v3.workspaces(id) VALUES(w) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  IF inserted=1 THEN
   INSERT INTO todo_v3.members VALUES(w,actor,'owner');
   list_id:=gen_random_uuid();
   INSERT INTO todo_v3.entity_ids VALUES(w,list_id,'list');
   INSERT INTO todo_v3.lists(workspace_id,id,name) VALUES(w,list_id,'Inbox');
  END IF;
 END IF;
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM todo_v3.members WHERE workspace_id=w AND user_id=actor) THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
 SELECT * INTO existing FROM todo_v3.devices WHERE workspace_id=w AND device_id=d;
 IF FOUND THEN
  IF existing.user_id<>actor OR existing.revoked THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
  g:=existing.generation;
 ELSE
  INSERT INTO todo_v3.devices(workspace_id,device_id,user_id) VALUES(w,d,actor) RETURNING generation INTO g;
 END IF;
 RETURN jsonb_build_object('protocolVersion',1,'workspaceId',w,'deviceId',d,'generation',g::text);
END $$;
-- Resolve the same personal workspace on every installation. Serialize
-- first registration for an actor; never trust a client-supplied owner ID.
CREATE FUNCTION todo_v3.connect_account(actor uuid,d uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE w uuid;reply jsonb;
BEGIN
 IF actor IS NULL OR d IS NULL THEN RAISE EXCEPTION 'invalid account connection' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('todo-v3-personal:'||actor::text,0));
 SELECT workspace_id INTO w FROM todo_v3.personal_workspaces WHERE user_id=actor;
 IF FOUND THEN RETURN todo_v3.handshake(actor,w,d,false)||jsonb_build_object('owner',actor);END IF;
 w:=gen_random_uuid();
 reply:=todo_v3.handshake(actor,w,d,true);
 INSERT INTO todo_v3.personal_workspaces VALUES(actor,w);
 RETURN reply||jsonb_build_object('owner',actor);
END $$;
CREATE FUNCTION todo_v3.ack(actor uuid,w uuid,d uuid,g bigint,confirmed bigint) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF confirmed IS NULL OR confirmed<0 OR confirmed>h THEN RAISE EXCEPTION 'invalid acknowledgement';END IF;
 UPDATE todo_v3.devices SET ack_cursor=greatest(ack_cursor,confirmed) WHERE workspace_id=w AND device_id=d;
END $$;
CREATE FUNCTION todo_v3.revoke_device(actor uuid,w uuid,d uuid,g bigint,target uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,true);
 IF NOT EXISTS(SELECT 1 FROM todo_v3.members WHERE workspace_id=w AND user_id=actor AND role='owner') THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
 UPDATE todo_v3.devices SET revoked=true WHERE workspace_id=w AND device_id=target;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown device';END IF;
END $$;
-- Only the authenticated owner of a known device may inspect their own
-- device roster, including the revoked state of that device for recovery.
CREATE FUNCTION todo_v3.device_page(actor uuid,w uuid,d uuid,g bigint,after_id uuid,page_size integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE own todo_v3.devices%ROWTYPE;rows jsonb;next_id uuid;can_revoke boolean;
BEGIN
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 SELECT * INTO own FROM todo_v3.devices WHERE workspace_id=w AND device_id=d AND user_id=actor AND generation=g;
 IF NOT FOUND THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
 IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid device page' USING ERRCODE='22023';END IF;
 SELECT EXISTS(SELECT 1 FROM todo_v3.members WHERE workspace_id=w AND user_id=actor AND role='owner') AND NOT own.revoked INTO can_revoke;
 -- Revoked device receives only its own status, not the roster.
 IF own.revoked THEN RETURN jsonb_build_object('currentRevoked',true,'canRevoke',false,'rows','[]'::jsonb,'next',NULL);END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('deviceId',device_id,'generation',generation::text,'revoked',revoked,'ackCursor',ack_cursor::text) ORDER BY device_id) FILTER(WHERE rn<=page_size),'[]'::jsonb),max(device_id::text) FILTER(WHERE rn=page_size AND total>page_size)::uuid INTO rows,next_id FROM
 (SELECT x.*,row_number() OVER(ORDER BY device_id) rn,count(*) OVER() total FROM (SELECT device_id,generation,revoked,ack_cursor FROM todo_v3.devices WHERE workspace_id=w AND user_id=actor AND (after_id IS NULL OR device_id>after_id) ORDER BY device_id LIMIT page_size+1) x) p;
 RETURN jsonb_build_object('currentRevoked',false,'canRevoke',can_revoke,'rows',rows,'next',next_id);
END $$;
-- Maintenance is owner-only, not granted to the request-serving role.
-- Keep all receipts until an explicit retention/identity policy is implemented.
CREATE FUNCTION todo_v3.compact(w uuid,through_cursor bigint) RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;f bigint;cut bigint;
BEGIN
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR through_cursor IS NULL OR through_cursor<0 OR through_cursor>h THEN RAISE EXCEPTION 'invalid compaction';END IF;
 SELECT greatest(f,least(through_cursor,coalesce(min(ack_cursor),h))) INTO cut FROM todo_v3.devices WHERE workspace_id=w AND NOT revoked;
 DELETE FROM todo_v3.commits WHERE workspace_id=w AND cursor<=cut;
 UPDATE todo_v3.workspaces SET floor=cut WHERE id=w;RETURN cut;
END $$;
-- Explicit owner-only maintenance. No automatic cascade or storage delete.
-- A content-free marker is synchronized using the ordinary commit protocol.
CREATE FUNCTION todo_v3.purge_task(w uuid,target uuid,expected_revision bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;r todo_v3.tasks%ROWTYPE;retired bigint;body jsonb;children jsonb;child_count bigint;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR target IS NULL OR expected_revision IS NULL OR expected_revision<2 THEN RAISE EXCEPTION 'invalid task retirement';END IF;
 SELECT revision INTO retired FROM todo_v3.task_tombstones WHERE workspace_id=w AND id=target;
 IF FOUND THEN
  IF retired-1<>expected_revision THEN RAISE EXCEPTION 'retirement revision conflict';END IF;
  RETURN jsonb_build_object('kind','task-tombstone','workspaceId',w,'id',target,'revision',retired::text);
 END IF;
 SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
 IF NOT FOUND OR r.status<>'deleted' OR r.revision<>expected_revision THEN RAISE EXCEPTION 'retirement requires deleted task at exact revision';END IF;
 IF r.series_id IS NOT NULL OR EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND (parent_id=target OR previous_id=target))
 OR EXISTS(SELECT 1 FROM todo_v3.task_dependencies WHERE workspace_id=w AND dependency_id=target)
 OR EXISTS(SELECT 1 FROM todo_v3.attachment_manifests WHERE workspace_id=w AND task_id=target)
 OR EXISTS(SELECT 1 FROM todo_v3.focus_sessions WHERE workspace_id=w AND task_id=target)
 THEN RAISE EXCEPTION 'retirement blocked by references or retained children';END IF;
 -- Bound the atomic commit, never split parent and child retirement.
 SELECT (SELECT count(*) FROM todo_v3.checklist_items WHERE workspace_id=w AND task_id=target)+(SELECT count(*) FROM todo_v3.reminders WHERE workspace_id=w AND task_id=target)+(SELECT count(*) FROM todo_v3.field_values WHERE workspace_id=w AND task_id=target) INTO child_count;
 IF child_count>999 THEN RAISE EXCEPTION 'retirement exceeds atomic commit budget';END IF;
 WITH removed AS (
  SELECT id,kind,revision FROM todo_v3.checklist_items WHERE workspace_id=w AND task_id=target
  UNION ALL SELECT id,kind,revision FROM todo_v3.reminders WHERE workspace_id=w AND task_id=target
  UNION ALL SELECT id,kind,revision FROM todo_v3.field_values WHERE workspace_id=w AND task_id=target
 ), marked AS (
  INSERT INTO todo_v3.child_tombstones(workspace_id,id,kind,revision)
  SELECT w,id,kind,revision+1 FROM removed RETURNING *
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',kind||'-tombstone','workspaceId',w,'id',id,'revision',revision::text) ORDER BY id),'[]'::jsonb) INTO children FROM marked;
 DELETE FROM todo_v3.checklist_items WHERE workspace_id=w AND task_id=target;
 DELETE FROM todo_v3.reminders WHERE workspace_id=w AND task_id=target;
 DELETE FROM todo_v3.field_values WHERE workspace_id=w AND task_id=target;
 retired:=r.revision+1;
 DELETE FROM todo_v3.task_tags WHERE workspace_id=w AND task_id=target;
 DELETE FROM todo_v3.task_dependencies WHERE workspace_id=w AND task_id=target;
 DELETE FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
 INSERT INTO todo_v3.task_tombstones(workspace_id,id,revision) VALUES(w,target,retired);
 body:=jsonb_build_object('kind','task-tombstone','workspaceId',w,'id',target,'revision',retired::text);
 h:=h+1;UPDATE todo_v3.workspaces SET head=h WHERE id=w;
 INSERT INTO todo_v3.commits VALUES(w,h,jsonb_build_array(body)||children);
 RETURN body;
END $$;
-- Only irreversibly revoked device receipts can be redacted. The original
-- operation identity is permanently reserved. Active-device predecessors
-- and idempotent exact retries must keep their original evidence.
CREATE FUNCTION todo_v3.redact_revoked_receipts(w uuid,target uuid,batch_limit integer) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR batch_limit IS NULL OR batch_limit NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'invalid receipt retention request';END IF;
 IF NOT EXISTS(SELECT 1 FROM todo_v3.devices WHERE workspace_id=w AND device_id=target AND revoked) THEN RAISE EXCEPTION 'receipt retention requires revoked device';END IF;
 UPDATE todo_v3.devices SET receipts_redacted=true WHERE workspace_id=w AND device_id=target;
 WITH chosen AS (SELECT operation_id FROM todo_v3.receipts WHERE workspace_id=w AND device_id=target AND request<>'{}'::jsonb ORDER BY operation_id LIMIT batch_limit)
 UPDATE todo_v3.receipts r SET request='{}'::jsonb,receipt='{}'::jsonb,undo_patch=NULL FROM chosen WHERE r.workspace_id=w AND r.operation_id=chosen.operation_id;
 GET DIAGNOSTICS n=ROW_COUNT;RETURN n;
END $$;
-- File transfers use the same actor/device/generation fence as sync. No
-- client can supply an object key; only active authorized manifests are returned.
CREATE FUNCTION todo_v3.attachment_authorize(actor uuid,w uuid,d uuid,g bigint,target uuid,writing boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF writing IS NULL THEN RAISE EXCEPTION 'invalid attachment direction';END IF;
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,writing);
 SELECT todo_v3.extension_json(w,a.id) INTO result FROM todo_v3.attachment_manifests a JOIN todo_v3.tasks t ON t.workspace_id=a.workspace_id AND t.id=a.task_id
 WHERE a.workspace_id=w AND a.id=target AND NOT a.archived AND t.status<>'deleted';
 IF result IS NULL THEN RAISE EXCEPTION 'attachment unavailable' USING ERRCODE='42501';END IF;
 RETURN result;
END $$;
-- Only the trusted HTTP handler can reserve a write. The lock orders this
-- reservation with retirement. No new provider write may begin without it.
CREATE FUNCTION todo_v3.begin_attachment_upload(actor uuid,w uuid,d uuid,g bigint,target uuid,reservation uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE body jsonb;
BEGIN
 IF reservation IS NULL THEN RAISE EXCEPTION 'invalid upload reservation' USING ERRCODE='22023';END IF;
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 body:=todo_v3.attachment_authorize(actor,w,d,g,target,true);
 IF (SELECT count(*) FROM todo_v3.attachment_uploads WHERE workspace_id=w AND attachment_id=target)>=16 THEN RAISE EXCEPTION 'upload reservations exhausted';END IF;
 INSERT INTO todo_v3.attachment_uploads VALUES(w,target,reservation,d,g);
 RETURN body;
END $$;
CREATE FUNCTION todo_v3.finish_attachment_upload(actor uuid,w uuid,d uuid,g bigint,target uuid,reservation uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 -- A previously authorized worker may release its own reservation even
 -- after revocation; this cannot authorize a new transfer.
 IF NOT EXISTS(SELECT 1 FROM todo_v3.devices WHERE workspace_id=w AND device_id=d AND user_id=actor AND generation=g) THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
 DELETE FROM todo_v3.attachment_uploads WHERE workspace_id=w AND attachment_id=target AND token=reservation AND device_id=d AND generation=g;
END $$;
CREATE FUNCTION todo_v3.retire_attachment(w uuid,target uuid,expected_revision bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;r todo_v3.attachment_manifests%ROWTYPE;rev bigint;body jsonb;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR target IS NULL OR expected_revision IS NULL OR expected_revision<2 THEN RAISE EXCEPTION 'invalid attachment retirement';END IF;
 SELECT revision INTO rev FROM todo_v3.child_tombstones WHERE workspace_id=w AND id=target AND kind='attachment';
 IF FOUND THEN
  IF rev-1<>expected_revision THEN RAISE EXCEPTION 'retirement revision conflict';END IF;
  RETURN jsonb_build_object('kind','attachment-tombstone','workspaceId',w,'id',target,'revision',rev::text);
 END IF;
 SELECT * INTO r FROM todo_v3.attachment_manifests WHERE workspace_id=w AND id=target;
 IF NOT FOUND OR NOT r.archived OR r.revision<>expected_revision THEN RAISE EXCEPTION 'retirement requires archived attachment at exact revision';END IF;
 IF EXISTS(SELECT 1 FROM todo_v3.attachment_uploads WHERE workspace_id=w AND attachment_id=target) THEN RAISE EXCEPTION 'retirement blocked by upload reservation';END IF;
 rev:=r.revision+1;
 INSERT INTO todo_v3.child_tombstones(workspace_id,id,kind,revision) VALUES(w,target,'attachment',rev);
 INSERT INTO todo_v3.attachment_gc(workspace_id,id,sha256,size_bytes) VALUES(w,target,r.sha256,r.size_bytes);
 DELETE FROM todo_v3.attachment_manifests WHERE workspace_id=w AND id=target;
 body:=jsonb_build_object('kind','attachment-tombstone','workspaceId',w,'id',target,'revision',rev::text);
 h:=h+1;UPDATE todo_v3.workspaces SET head=h WHERE id=w;
 INSERT INTO todo_v3.commits VALUES(w,h,jsonb_build_array(body));
 RETURN body;
END $$;
-- Maintenance worker only: immutable identity and path; repeated removal
-- is safe because no provider upload can start after retirement.
CREATE FUNCTION todo_v3.pending_attachment_gc(w uuid,batch_limit integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF batch_limit IS NULL OR batch_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid gc limit';END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('workspaceId',w,'id',id,'sha256',sha256) ORDER BY id),'[]'::jsonb) FROM
  (SELECT id,sha256 FROM todo_v3.attachment_gc WHERE workspace_id=w AND NOT completed ORDER BY id LIMIT batch_limit) q);
END $$;
CREATE FUNCTION todo_v3.complete_attachment_gc(w uuid,target uuid,hash text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 UPDATE todo_v3.attachment_gc SET completed=true WHERE workspace_id=w AND id=target AND sha256=hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown gc identity';END IF;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA todo_v3 FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA todo_v3 FROM PUBLIC;
COMMIT;
