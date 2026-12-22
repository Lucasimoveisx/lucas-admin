-- Reforma 21/12/2026: campos estruturados que faltavam.
-- Idempotente, sem apagar nem inventar dados. Não envia nada,
-- não gera cobrança/convite e não altera envio automático.

-- Chamados: fim da janela e identificação do prestador.
alter table public.chamados
  add column if not exists data_agendamento_fim timestamptz,
  add column if not exists prestador_nome text,
  add column if not exists prestador_identificacao text;

alter table public.chamados drop constraint if exists chamados_janela_check;
alter table public.chamados add constraint chamados_janela_check
  check (
    data_agendamento_fim is null
    or data_agendamento is null
    or data_agendamento_fim >= data_agendamento
  );

-- Status em andamento também na linha do tempo (0020 só corrigiu chamados).
alter table public.chamado_mensagens drop constraint if exists chamado_mensagens_status_acompanhamento_check;
alter table public.chamado_mensagens add constraint chamado_mensagens_status_acompanhamento_check
  check (status_acompanhamento is null or status_acompanhamento in
    ('registrado','direcionado','aguardando_agendamento','agendado','em_andamento',
     'em_execucao','aguardando_peca_retorno','concluido','cancelado'));

-- Seguro: saldo de assistência separado da observação livre.
alter table public.seguros
  add column if not exists assistencia_saldo integer,
  add column if not exists assistencia_validade date,
  add column if not exists assistencia_observacao text;

alter table public.seguros drop constraint if exists seguros_assistencia_saldo_check;
alter table public.seguros add constraint seguros_assistencia_saldo_check
  check (assistencia_saldo is null or assistencia_saldo >= 0);

-- Contrato: competência do condomínio pode vir defasada do vencimento.
-- defasagem 1 = boleto que vence em janeiro é competência de dezembro.
alter table public.contratos
  add column if not exists condominio_defasagem_meses integer not null default 0,
  add column if not exists condominio_metodo text not null default 'ciclo_proporcional';

alter table public.contratos drop constraint if exists contratos_condominio_defasagem_check;
alter table public.contratos add constraint contratos_condominio_defasagem_check
  check (condominio_defasagem_meses between 0 and 3);

alter table public.contratos drop constraint if exists contratos_condominio_metodo_check;
alter table public.contratos add constraint contratos_condominio_metodo_check
  check (condominio_metodo in (
    'ciclo_proporcional',
    'defasado_sem_estimativa',
    'defasado_com_ajuste'
  ));

-- Documento financeiro: competência já existia; separar vencimento,
-- parcela ordinária e responsável evita misturar fundo de reserva.
alter table public.documentos_financeiros
  add column if not exists vencimento date,
  add column if not exists valor_ordinario numeric,
  add column if not exists valor_fundo_reserva numeric,
  add column if not exists responsavel text,
  add column if not exists observacao text;

alter table public.documentos_financeiros drop constraint if exists documentos_financeiros_valores_check;
alter table public.documentos_financeiros add constraint documentos_financeiros_valores_check
  check (
    (valor_ordinario is null or valor_ordinario >= 0)
    and (valor_fundo_reserva is null or valor_fundo_reserva >= 0)
  );

alter table public.documentos_financeiros drop constraint if exists documentos_financeiros_responsavel_check;
alter table public.documentos_financeiros add constraint documentos_financeiros_responsavel_check
  check (responsavel is null or responsavel in ('locador','locatario','compartilhado','a_classificar'));

create index if not exists chamados_janela_idx
  on public.chamados (data_agendamento, data_agendamento_fim);
create index if not exists seguros_assistencia_idx
  on public.seguros (assistencia_saldo, assistencia_validade);
create index if not exists documentos_financeiros_competencia_idx
  on public.documentos_financeiros (contrato_id, competencia, vencimento);

grant select, insert, update, delete on public.chamados to authenticated;
grant select, insert, update, delete on public.chamado_mensagens to authenticated;
grant select, insert, update, delete on public.seguros to authenticated;
grant select, insert, update, delete on public.contratos to authenticated;
grant select, insert, update, delete on public.documentos_financeiros to authenticated;
