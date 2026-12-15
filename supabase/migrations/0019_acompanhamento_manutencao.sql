-- Acompanhamento de manutenção: direcionamento externo, protocolo,
-- agendamento, próximo passo e linha do tempo. Idempotente.
-- Não envia nada e não gera acesso/convite.
alter table public.chamados
  add column if not exists destino_acompanhamento text,
  add column if not exists data_direcionamento date,
  add column if not exists protocolo_externo text,
  add column if not exists data_abertura_externa date,
  add column if not exists data_agendamento timestamptz,
  add column if not exists contato_responsavel text,
  add column if not exists observacao_acompanhamento text,
  add column if not exists status_acompanhamento text not null default 'registrado',
  add column if not exists proximo_passo text,
  add column if not exists data_proximo_passo date,
  add column if not exists updated_at timestamptz not null default now();

alter table public.chamados drop constraint if exists chamados_destino_acompanhamento_check;
alter table public.chamados add constraint chamados_destino_acompanhamento_check
  check (destino_acompanhamento is null or destino_acompanhamento in ('porto','proprietario','sindico','prestador','outro'));
alter table public.chamados drop constraint if exists chamados_status_acompanhamento_check;
alter table public.chamados add constraint chamados_status_acompanhamento_check
  check (status_acompanhamento in ('registrado','direcionado','aguardando_agendamento','agendado','em_execucao','aguardando_peca_retorno','concluido','cancelado'));

-- Deriva só do status já existente; não inventa protocolo nem datas.
update public.chamados set status_acompanhamento = case
  when status = 'direcionado' then 'direcionado'
  when status = 'aguardando_retorno' then 'aguardando_agendamento'
  when status in ('resolvido','fechado') then 'concluido'
  else 'registrado' end
where status_acompanhamento = 'registrado';

alter table public.chamado_mensagens
  add column if not exists tipo_evento text not null default 'resposta',
  add column if not exists status_acompanhamento text,
  add column if not exists data_evento timestamptz;
alter table public.chamado_mensagens drop constraint if exists chamado_mensagens_tipo_evento_check;
alter table public.chamado_mensagens add constraint chamado_mensagens_tipo_evento_check
  check (tipo_evento in ('resposta','acompanhamento','atualizacao'));
alter table public.chamado_mensagens drop constraint if exists chamado_mensagens_status_acompanhamento_check;
alter table public.chamado_mensagens add constraint chamado_mensagens_status_acompanhamento_check
  check (status_acompanhamento is null or status_acompanhamento in ('registrado','direcionado','aguardando_agendamento','agendado','em_execucao','aguardando_peca_retorno','concluido','cancelado'));

create index if not exists chamados_acompanhamento_idx
  on public.chamados (status_acompanhamento, data_agendamento, data_proximo_passo);
create index if not exists chamado_mensagens_timeline_idx
  on public.chamado_mensagens (chamado_id, data_evento, created_at);
grant select, insert, update, delete on public.chamados to authenticated;
grant select, insert, update, delete on public.chamado_mensagens to authenticated;
