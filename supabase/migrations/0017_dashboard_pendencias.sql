-- Dashboard: ordem e prioridade editáveis das pendências.
-- Idempotente. Não ativa envio, cobrança, convite ou notificação.
create table if not exists public.dashboard_pendencias (
  chave text primary key,
  prioridade text not null default 'media'
    check (prioridade in ('baixa','media','alta','urgente')),
  ordem int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.dashboard_pendencias enable row level security;
drop policy if exists "dashboard pendencias admin" on public.dashboard_pendencias;
create policy "dashboard pendencias admin" on public.dashboard_pendencias
  for all using (public.sou_admin()) with check (public.sou_admin());
grant select, insert, update, delete on public.dashboard_pendencias to authenticated;
