-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0018: assinaturas por documento + caução em parcelas.
-- Idempotente. Não ativa envio, cobrança, convite ou notificação.
-- Documento só entra no sistema depois de assinado: por isso o padrão
-- de assinatura_status é 'assinado' e os campos são editáveis pelo Lucas.

alter table public.anexos_contrato
  add column if not exists assinatura_status text not null default 'assinado',
  add column if not exists assinantes text,
  add column if not exists assinatura_data date,
  add column if not exists assinatura_plataforma text,
  add column if not exists assinatura_observacao text;

alter table public.anexos_contrato
  drop constraint if exists anexos_contrato_assinatura_status_check;
alter table public.anexos_contrato
  add constraint anexos_contrato_assinatura_status_check
  check (assinatura_status in ('assinado', 'aguardando_assinatura', 'nao_aplicavel'));

-- Comprovante de caução pode ser guardado como anexo próprio.
alter table public.anexos_contrato
  drop constraint if exists anexos_contrato_tipo_documento_check;
alter table public.anexos_contrato
  add constraint anexos_contrato_tipo_documento_check
  check (tipo_documento in (
    'locacao', 'administracao', 'intermediacao', 'termo',
    'laudo_entrada', 'laudo_saida', 'contestacao',
    'comprovante_caucao', 'outro'
  ));

create table if not exists public.caucao_parcelas (
  id bigint generated always as identity primary key,
  contrato_id bigint not null references public.contratos(id) on delete cascade,
  descricao text not null default 'Parcela da caução',
  valor numeric(12,2) not null default 0 check (valor >= 0),
  data_prevista date,
  data_deposito date,
  status text not null default 'prevista'
    check (status in ('prevista', 'depositada', 'pendente', 'cancelada')),
  comprovante_anexo_id bigint references public.anexos_contrato(id) on delete set null,
  comprovante_descricao text,
  observacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists caucao_parcelas_contrato_idx
  on public.caucao_parcelas (contrato_id, data_prevista, id);

alter table public.caucao_parcelas enable row level security;
drop policy if exists "caucao parcelas admin" on public.caucao_parcelas;
create policy "caucao parcelas admin" on public.caucao_parcelas
  for all using (public.sou_admin()) with check (public.sou_admin());

grant select, insert, update, delete on public.caucao_parcelas to authenticated;
grant select, insert, update, delete on public.anexos_contrato to authenticated;

-- Não altera config_lembretes nem liga qualquer envio.
