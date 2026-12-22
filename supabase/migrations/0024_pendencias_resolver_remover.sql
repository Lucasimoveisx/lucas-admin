-- Dashboard: resolver/remover pendência sem apagar o documento de origem.
alter table public.dashboard_pendencias
  add column if not exists status text not null default 'aberta';
alter table public.dashboard_pendencias drop constraint if exists dashboard_pendencias_status_check;
alter table public.dashboard_pendencias add constraint dashboard_pendencias_status_check
  check (status in ('aberta', 'resolvida', 'removida'));
grant select, insert, update, delete on public.dashboard_pendencias to authenticated;
