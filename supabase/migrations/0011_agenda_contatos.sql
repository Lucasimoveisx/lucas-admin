-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0011: agenda de contatos (condomínio, síndico, portaria,
-- zelador, administração).
--
-- Rodar no SQL Editor do Supabase (New query > Run). Pode rodar mais
-- de uma vez sem erro. O app funciona mesmo antes dela, mas sem a aba
-- de Contatos: a página avisa que a agenda ainda não foi criada.
--
-- Para que serve: guardar os telefones e horários que a administração
-- usa na operação — síndico, portaria, zelador, administração do
-- condomínio. O contato pode estar ligado a um imóvel ou contrato (o
-- endereço já vem preenchido dele) ou ser avulso, sem vínculo nenhum
-- (ex.: um condomínio que ainda vai ser captado, ou um contato geral).
-- Só a administração vê — o locador, o inquilino e o Portal anônimo
-- nunca tocam nestes contatos.

-- ---------------------------------------------------------------- contatos
create table if not exists public.agenda_contatos (
  id bigint generated always as identity primary key,
  nome text not null, -- ex.: nome do condomínio ou da pessoa
  tipo text not null check (tipo in ('condominio','sindico','portaria','zelador','administracao','outro')),
  telefone text not null default '',
  telefone2 text,
  email text,
  endereco text not null default '',
  horarios text, -- ex.: "seg–sex 8h–18h"
  imovel_id bigint references public.imoveis(id) on delete set null,
  contrato_id bigint references public.contratos(id) on delete set null,
  observacao text,
  created_at timestamptz not null default now()
);

alter table public.agenda_contatos enable row level security;

drop policy if exists "agenda_contatos admin" on public.agenda_contatos;
create policy "agenda_contatos admin" on public.agenda_contatos
  for all using (public.sou_admin()) with check (public.sou_admin());

-- O cliente (anon key) precisa poder ler/escrever a tabela; o RLS acima
-- é quem decide quem pode o quê.
grant select, insert, update, delete on public.agenda_contatos to authenticated;
