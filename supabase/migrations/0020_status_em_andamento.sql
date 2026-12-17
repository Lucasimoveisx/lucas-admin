-- Status de acompanhamento "em_andamento" (Em andamento) nos chamados.
-- Chamado agendado/repassado aguardando técnico ou responsável fica
-- "agendado/em andamento" — nunca "atrasado" só por estar aguardando.
-- Idempotente: pode rodar mais de uma vez. Não apaga nem altera dados
-- existentes, não envia nada e não gera acesso/convite.
-- Pré-requisito: migration 0019 (colunas de acompanhamento).

alter table public.chamados drop constraint if exists chamados_status_acompanhamento_check;
alter table public.chamados add constraint chamados_status_acompanhamento_check
  check (status_acompanhamento in ('registrado','direcionado','aguardando_agendamento','agendado','em_andamento','em_execucao','aguardando_peca_retorno','concluido','cancelado'));

alter table public.chamado_mensagens drop constraint if exists chamado_mensagens_status_acompanhamento_check;
alter table public.chamado_mensagens add constraint chamado_mensagens_status_acompanhamento_check
  check (status_acompanhamento is null or status_acompanhamento in ('registrado','direcionado','aguardando_agendamento','agendado','em_andamento','em_execucao','aguardando_peca_retorno','concluido','cancelado'));
