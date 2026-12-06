-- Replay the exact old receipt and read the old workspace.
SET ROLE service_role;
SELECT public.:"gateway"('e2000000-0000-4000-8000-000000000001','push','{"protocolVersion":1,"workspaceId":"e1000000-0000-4000-8000-000000000001","deviceId":"e3000000-0000-4000-8000-000000000001","generation":"1","operationId":"e5000000-0000-4000-8000-000000000002","predecessor":null,"command":{"type":"task.create","id":"e4000000-0000-4000-8000-000000000002","listId":"e4000000-0000-4000-8000-000000000001","title":"Legacy confirmed task","notes":"Synthetic epoch fixture","priority":2}}'::jsonb);
SELECT public.:"gateway"('e2000000-0000-4000-8000-000000000001','bootstrap','{"workspaceId":"e1000000-0000-4000-8000-000000000001","deviceId":"e3000000-0000-4000-8000-000000000001","generation":"1"}'::jsonb);
