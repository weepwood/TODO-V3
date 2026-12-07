-- Operator-only read-only footprint report for the independent V3 database.
-- Global physical allocation is not per-workspace and is not live payload size.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='2s';
SELECT coalesce(jsonb_agg(jsonb_build_object(
 'table',c.relname,'estimatedRows',greatest(c.reltuples,0)::bigint,
 'estimateAvailable',c.reltuples>=0,
 'heapMainBytes',pg_relation_size(c.oid),
 'tableBytes',pg_table_size(c.oid),
 'indexBytes',pg_indexes_size(c.oid),
 'totalBytes',pg_total_relation_size(c.oid),
 'estimatedDeadTuples',s.n_dead_tup,
 'lastAnalyze',greatest(s.last_analyze,s.last_autoanalyze),
 'lastVacuum',greatest(s.last_vacuum,s.last_autovacuum)
 ) ORDER BY pg_total_relation_size(c.oid) DESC,c.relname),'[]'::jsonb)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
LEFT JOIN pg_stat_user_tables s ON s.relid=c.oid
WHERE n.nspname='todo_v3' AND c.relkind='r';
COMMIT;
