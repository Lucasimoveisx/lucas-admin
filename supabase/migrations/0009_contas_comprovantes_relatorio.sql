-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0009: contas e comprovantes mensais + base do relatório
-- demonstrativo por período.
--
-- Rodar no SQL Editor do Supabase (New query > Run). Pode rodar mais
-- de uma vez sem erro. O app funciona mesmo antes dela, mas sem a aba
-- de Documentos & Relatórios: o formulário avisa que o armazenamento
-- ainda não foi criado.
--
-- O que é guardado aqui: todo mês, as contas (boleto do condomínio,
-- guia do IPTU, etc.) e os comprovantes de pagamento de tudo, com ou
-- sem arquivo anexo. Só a administração vê — o locador, o inquilino
-- e o Portal anônimo nunca tocam nestes arquivos. O relatório
-- demonstrativo é montado pelo app a partir das cobranças (aluguel,
-- condomínio, IPTU, outros) e destes documentos; nada do relatório
-- é salvo em tabela.

-- ---------------------------------------------------------------- bucket
-- Bucket privado "documentos-financeiros": os arquivos das contas e
-- dos comprovantes ficam aqui.
insert into storage.buckets (id, name, public)
values ('documentos-financeiros', 'documentos-financeiros', false)
on conflict (id) do nothing;

-- RLS do Storage: só admin mexe nos arquivos do bucket.
-- Locador, inquilino e anônimo não conseguem nem listar.
drop policy if exists "documentos-financeiros admin le" on storage.objects;
create policy "documentos-financeiros admin le" on storage.objects
  for select using (bucket_id = 'documentos-financeiros' and public.sou_admin());
drop policy if exists "documentos-financeiros admin insere" on storage.objects;
create policy "documentos-financeiros admin insere" on storage.objects
  for insert with check (bucket_id = 'documentos-financeiros' and public.sou_admin());
drop policy if exists "documentos-financeiros admin atualiza" on storage.objects;
create policy "documentos-financeiros admin atualiza" on storage.objects
  for update using (bucket_id = 'documentos-financeiros' and public.sou_admin())
  with check (bucket_id = 'documentos-financeiros' and public.sou_admin());
drop policy if exists "documentos-financeiros admin exclui" on storage.objects;
create policy "documentos-financeiros admin exclui" on storage.objects
  for delete using (bucket_id = 'documentos-financeiros' and public.sou_admin());

-- ---------------------------------------------------------------- metadados
-- Uma conta ou comprovante pode existir sem arquivo anexo (só os dados
-- preenchidos) e pode existir com arquivo (PDF ou imagem). O arquivo é
-- opcional: caminho e nome ficam nulos quando não há anexo.
create table if not exists public.documentos_financeiros (
  id bigint generated always as identity primary key,
  contrato_id bigint not null references public.contratos(id) on delete restrict,
  cobranca_id bigint references public.cobrancas(id) on delete set null,
  competencia text not null, -- YYYY-MM, ex.: '2027-01'
  tipo text not null check (tipo in ('conta','comprovante')),
  descricao text not null,
  valor numeric not null default 0 check (valor >= 0),
  data date not null default current_date,
  caminho text, -- caminho no bucket; nulo quando não há arquivo anexo
  nome_arquivo text,
  tamanho_bytes int,
  created_at timestamptz not null default now()
);

alter table public.documentos_financeiros enable row level security;

drop policy if exists "documentos_financeiros admin" on public.documentos_financeiros;
create policy "documentos_financeiros admin" on public.documentos_financeiros
  for all using (public.sou_admin()) with check (public.sou_admin());

-- O cliente (anon key) precisa poder ler/escrever a tabela; o RLS acima
-- é quem decide quem pode o quê.
grant select, insert, update, delete on public.documentos_financeiros to authenticated;
