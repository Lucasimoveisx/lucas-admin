-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0012: seguros (apólices) + lembrete de renovação.
--
-- Rodar no SQL Editor do Supabase (New query > Run). Pode rodar mais
-- de uma vez sem erro. O app funciona mesmo antes dela, mas sem a aba
-- de Seguros: o formulário avisa que o armazenamento ainda não foi
-- criado.
--
-- O que é guardado aqui: a apólice de seguro de cada imóvel/contrato
-- (a do Ap 307 é o seguro incêndio, exigido pelo contrato de locação),
-- com seguradora, número da apólice, vigência e data de renovação, com
-- ou sem o arquivo PDF anexo. Só a administração vê — o locador, o
-- inquilino e o Portal anônimo nunca tocam nestes arquivos. O lembrete
-- de renovação aparece na Agenda (30 dias antes, 7 dias antes e no dia).

-- ---------------------------------------------------------------- bucket
-- Bucket privado "apolices": os PDFs das apólices ficam aqui.
insert into storage.buckets (id, name, public)
values ('apolices', 'apolices', false)
on conflict (id) do nothing;

-- RLS do Storage: só admin mexe nos arquivos do bucket.
-- Locador, inquilino e anônimo não conseguem nem listar.
drop policy if exists "apolices admin le" on storage.objects;
create policy "apolices admin le" on storage.objects
  for select using (bucket_id = 'apolices' and public.sou_admin());
drop policy if exists "apolices admin insere" on storage.objects;
create policy "apolices admin insere" on storage.objects
  for insert with check (bucket_id = 'apolices' and public.sou_admin());
drop policy if exists "apolices admin atualiza" on storage.objects;
create policy "apolices admin atualiza" on storage.objects
  for update using (bucket_id = 'apolices' and public.sou_admin())
  with check (bucket_id = 'apolices' and public.sou_admin());
drop policy if exists "apolices admin exclui" on storage.objects;
create policy "apolices admin exclui" on storage.objects
  for delete using (bucket_id = 'apolices' and public.sou_admin());

-- ---------------------------------------------------------------- metadados
-- Uma apólice pode existir sem arquivo anexo (só os dados preenchidos)
-- e pode existir com o PDF anexo. O arquivo é opcional: caminho e nome
-- ficam nulos quando não há anexo. A data de renovação, em geral, é a
-- mesma do fim da vigência — o app sugere o fim da vigência quando a
-- renovação fica em branco, mas deixa mudar.
create table if not exists public.seguros (
  id bigint generated always as identity primary key,
  contrato_id bigint references public.contratos(id) on delete set null,
  imovel_id bigint references public.imoveis(id) on delete set null,
  seguradora text not null,
  numero_apolice text not null,
  tipo text not null check (tipo in ('incendio', 'residencial', 'outro')),
  cobertura text,
  premio numeric check (premio is null or premio >= 0),
  inicio_vigencia date,
  fim_vigencia date,
  data_renovacao date,
  arquivo text, -- caminho no bucket; nulo quando não há arquivo anexo
  nome_arquivo text,
  tamanho_bytes int,
  observacao text,
  created_at timestamptz not null default now()
);

alter table public.seguros enable row level security;

drop policy if exists "seguros admin" on public.seguros;
create policy "seguros admin" on public.seguros
  for all using (public.sou_admin()) with check (public.sou_admin());

-- O cliente (anon key) precisa poder ler/escrever a tabela; o RLS acima
-- é quem decide quem pode o quê.
grant select, insert, update, delete on public.seguros to authenticated;
