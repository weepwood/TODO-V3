import {readFileSync} from 'node:fs';
const root=new URL('../supabase/schema/v3/',import.meta.url);
export const upgradeSteps=[
 'device-management-upgrade.sql','task-patch-upgrade.sql','task-progress-upgrade.sql',
 'task-status-upgrade.sql','task-plan-upgrade.sql','task-plan-start-upgrade.sql',
 'task-period-child-upgrade.sql','checklist-lifecycle-upgrade.sql','checklist-window-upgrade.sql',
 'period-inheritance-upgrade.sql','focus-clock-upgrade.sql','template-capture-upgrade.sql','focus-cycle-upgrade.sql','habit-lifecycle-upgrade.sql','habit-schedule-upgrade.sql','habit-reminder-upgrade.sql','focus-habit-upgrade.sql','habit-target-upgrade.sql','habit-journal-upgrade.sql','focus-queue-upgrade.sql','focus-habit-binding-upgrade.sql','focus-cycle-habit-upgrade.sql','focus-queue-budget-upgrade.sql','focus-queue-split-upgrade.sql','task-execution-hold','sync-epoch2-gateway.sql'
];
function executionHoldBody(){
 const core=readFileSync(new URL('core.sql',root),'utf8');
 const definition=(name,replace=false)=>{
  const marker='CREATE FUNCTION todo_v3.'+name+'(',start=core.indexOf(marker),end=core.indexOf('$$;',start);
  if(start<0||end<0||core.indexOf(marker,start+marker.length)!==-1)throw Error('unexpected canonical definition: '+name);
  const sql=core.slice(start,end+3);
  return replace?sql.replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'):sql;
 };
 const column=core.split('\n').filter(line=>line.startsWith('ALTER TABLE todo_v3.tasks ADD COLUMN execution_hold '));
 if(column.length!==1)throw Error('unexpected execution hold column');
 const reminderConstraint=core.split('\n').filter(line=>line.startsWith('ALTER TABLE todo_v3.reminders ADD CONSTRAINT reminders_when_valid '));
 if(reminderConstraint.length!==1)throw Error('unexpected reminder constraint');
 const dropPrior=`DO $$ DECLARE names text[]; BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='todo_v3.reminders'::regclass AND contype='c' AND position('valid_temporal(when_value)' in pg_get_constraintdef(oid))>0;
 IF coalesce(array_length(names,1),0)<>1 THEN RAISE EXCEPTION 'unexpected prior reminder constraint';END IF;
 EXECUTE format('ALTER TABLE todo_v3.reminders DROP CONSTRAINT %I',names[1]);
 END $$;`;
 return [definition('valid_execution_hold'),column[0],definition('valid_reminder_when'),dropPrior,reminderConstraint[0],definition('task_json',true),definition('push',true)].join('\n');
}
function body(file){
 if(file==='task-execution-hold')return executionHoldBody();
 const text=readFileSync(new URL(file,root),'utf8').replace(/\r\n/g,'\n').trim();
 const lines=text.split('\n'),begin=lines.indexOf('BEGIN;'),end=lines.lastIndexOf('COMMIT;');
 if(begin<0||end!==lines.length-1||lines.filter(s=>s==='BEGIN;'||s==='COMMIT;').length!==2||lines.slice(0,begin).some(s=>s.trim()&&!s.trim().startsWith('--'))||lines.some(s=>s.startsWith('\\')))throw Error('unexpected transaction boundary: '+file);
 return lines.slice(begin+1,end).join('\n');
}
const guard=`DO $$ BEGIN
 IF to_regprocedure('public.todo_v3_sync_epoch2(uuid,text,jsonb)') IS NOT NULL
 OR has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE')
 OR position('client-upgrade-required' in pg_get_functiondef('public.todo_v3_sync(uuid,text,jsonb)'::regprocedure))=0
 OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='todo_v3' AND table_name='tasks' AND column_name='task_period')
 THEN RAISE EXCEPTION 'maintenance fence or initial schema required';END IF;
END $$;`;
process.stdout.write(['-- Review-only generated upgrade from the initial deployed migration.','-- Requires completed maintenance fence and drained requests; no legacy fallback.','BEGIN;',guard,"SET LOCAL todo_v3.upgrade_epoch = '2';",...upgradeSteps.map(f=>'-- '+f+'\n'+body(f)),'COMMIT;',''].join('\n'));
