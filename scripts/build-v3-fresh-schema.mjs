// Assemble the independent pre-release baseline from canonical sources.
// Never execute automatically; emit an auditable, single-transaction SQL artifact.
import {readFileSync} from 'node:fs';
const root=new URL('../supabase/schema/v3/',import.meta.url);
const steps=['core.sql','backend-role.sql','edge-gateway.sql','sync-epoch2-gateway.sql','sync-byte-budget.sql','sync-commit-fragment.sql','sync-snapshot.sql','sync-retention.sql'];
function body(file){
 const lines=readFileSync(new URL(file,root),'utf8').replace(/\r\n/g,'\n').trim().split('\n');
 const begin=lines.indexOf('BEGIN;'),end=lines.lastIndexOf('COMMIT;');
 if(begin<0||end!==lines.length-1||lines.filter(s=>s==='BEGIN;'||s==='COMMIT;').length!==2||lines.slice(0,begin).some(s=>s.trim()&&!s.trim().startsWith('--'))||lines.some(s=>s.startsWith('\\')))throw Error('unexpected transaction boundary: '+file);
 return lines.slice(begin+1,end).join('\n');
}
const guard=`DO $$ BEGIN
 IF to_regnamespace('todo_v3') IS NOT NULL
 OR to_regclass('public.todo_workspaces') IS NOT NULL
 OR to_regprocedure('public.todo_v3_sync(uuid,text,jsonb)') IS NOT NULL
 OR to_regprocedure('public.todo_v3_sync_epoch2(uuid,text,jsonb)') IS NOT NULL
 OR to_regprocedure('public.todo_v3_commit_fragment_epoch2(uuid,jsonb)') IS NOT NULL
 OR to_regprocedure('public.todo_v3_snapshot_epoch2(uuid,text,jsonb)') IS NOT NULL
 THEN RAISE EXCEPTION 'independent empty V3 database required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='todo_v3_backend') THEN
  CREATE ROLE todo_v3_backend NOLOGIN NOBYPASSRLS NOINHERIT NOCREATEDB NOCREATEROLE;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='todo_v3_backend' AND (rolcanlogin OR rolbypassrls OR rolsuper OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication))
 THEN RAISE EXCEPTION 'unsafe V3 backend role';END IF;
END $$;`;
process.stdout.write(['-- Independent V3 fresh schema, review-only. Never apply to V2 or live databases.','-- Supabase storage bucket, runtime secrets and deployment are separate.', 'BEGIN;',guard,...steps.map(f=>'-- '+f+'\n'+body(f)),'COMMIT;',''].join('\n'));
