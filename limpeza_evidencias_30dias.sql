-- ============================================================
-- PS Control — Limpeza automática das Evidências (30 dias)
-- Rodar UMA VEZ no SQL Editor de CADA obra.
--
-- Libera usuários logados a apagar do Storage SOMENTE fotos com mais de
-- 30 dias. Quem apaga é o próprio app, uma vez por dia
-- (src/hooks/useEvidenciasCleanup.ts). A exclusão é definitiva.
-- Os registros de entrada e saída (tabela visits) não são afetados.
--
-- Para desligar a limpeza nesta obra:
--   drop policy "auth_delete_visit_photos_30d" on storage.objects;
-- ============================================================

drop policy if exists "auth_delete_visit_photos_30d" on storage.objects;
create policy "auth_delete_visit_photos_30d" on storage.objects
  for delete to authenticated
  using (bucket_id = 'visit-photos' and created_at < now() - interval '30 days');

-- Conferência: devem aparecer a policy acima (objects) e uma de exclusão
-- em visit_photos (já criada pelos scripts de setup da obra).
select schemaname, tablename, policyname, cmd
from pg_policies
where tablename in ('objects', 'visit_photos') and cmd in ('DELETE', 'ALL')
order by tablename, policyname;
