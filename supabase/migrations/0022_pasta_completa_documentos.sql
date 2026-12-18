-- Pasta completa do imóvel (17/12/2026): todos os documentos do imóvel
-- dentro do sistema — contratos, termo, laudo, apólice, boleto e
-- comprovante do seguro, boletos/contas, manuais e demonstrativos —
-- com título/observação editáveis pelo Lucas. Idempotente.
-- Só admin vê (RLS da migration 0005 continua valendo).
-- Não envia nada, não gera acesso/convite/cobrança e não liga lembrete.

alter table public.anexos_contrato
  add column if not exists titulo text,
  add column if not exists observacao text;

alter table public.anexos_contrato
  drop constraint if exists anexos_contrato_tipo_documento_check;
alter table public.anexos_contrato
  add constraint anexos_contrato_tipo_documento_check
  check (tipo_documento in (
    'locacao', 'administracao', 'intermediacao', 'termo',
    'laudo_entrada', 'laudo_saida', 'contestacao',
    'comprovante_caucao', 'apolice', 'boleto_seguro',
    'comprovante_seguro', 'boleto_condominio', 'conta_consumo',
    'manual', 'demonstrativo', 'outro'
  ));

create index if not exists anexos_contrato_pasta_idx
  on public.anexos_contrato (contrato_id, tipo_documento, created_at desc);

grant select, insert, update, delete on public.anexos_contrato to authenticated;
