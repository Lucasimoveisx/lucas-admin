-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0005: anexos de contrato (pasta do inquilino, só admin vê)
-- + último acesso dos usuários (Gerenciador de acessos).
--
-- Rodar no SQL Editor do Supabase (New query > Run). Pode rodar mais
-- de uma vez sem erro. O app funciona mesmo antes dela, mas sem a aba
-- de anexos: o upload avisa que o armazenamento ainda não foi criado.

-- ---------------------------------------------------------------- bucket
-- Bucket privado "contratos": os PDFs dos contratos ficam aqui.
insert into storage.buckets (id, name, public)
values ('contratos', 'contratos', false)
on conflict (id) do nothing;

-- RLS do Storage: só admin mexe nos arquivos do bucket "contratos".
-- Locador, inquilino e anônimo não conseguem nem listar.
drop policy if exists "contratos admin le" on storage.objects;
create policy "contratos admin le" on storage.objects
  for select using (bucket_id = 'contratos' and public.sou_admin());
drop policy if exists "contratos admin insere" on storage.objects;
create policy "contratos admin insere" on storage.objects
  for insert with check (bucket_id = 'contratos' and public.sou_admin());
drop policy if exists "contratos admin atualiza" on storage.objects;
create policy "contratos admin atualiza" on storage.objects
  for update using (bucket_id = 'contratos' and public.sou_admin())
  with check (bucket_id = 'contratos' and public.sou_admin());
drop policy if exists "contratos admin exclui" on storage.objects;
create policy "contratos admin exclui" on storage.objects
  for delete using (bucket_id = 'contratos' and public.sou_admin());

-- ---------------------------------------------------------------- metadados
-- Um anexo pode existir antes do contrato ser cadastrado (é o caso do
-- Ap 307: o PDF é lido para preencher o cadastro). contrato_id fica
-- nulo até o contrato existir; inquilino_nome organiza a "pasta".
create table if not exists public.anexos_contrato (
  id bigint generated always as identity primary key,
  contrato_id bigint references public.contratos(id) on delete set null,
  inquilino_nome text not null,
  tipo_documento text not null check (tipo_documento in ('locacao','administracao','intermediacao','outro')),
  nome_arquivo text not null,
  caminho text not null unique,
  tamanho_bytes int,
  created_at timestamptz not null default now()
);

alter table public.anexos_contrato enable row level security;

drop policy if exists "anexos admin" on public.anexos_contrato;
create policy "anexos admin" on public.anexos_contrato
  for all using (public.sou_admin()) with check (public.sou_admin());

-- O cliente (anon key) precisa poder ler/escrever a tabela; o RLS acima
-- é quem decide quem pode o quê.
grant select, insert, update, delete on public.anexos_contrato to authenticated;

-- ---------------------------------------------------------------- último acesso
-- Preenchido pelo app a cada login (Login.tsx). Sem ele, o Gerenciador
-- de acessos mostra "—" até o primeiro login registrado.
alter table public.profiles add column if not exists ultimo_acesso timestamptz;
