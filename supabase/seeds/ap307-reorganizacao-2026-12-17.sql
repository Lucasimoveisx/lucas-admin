-- Ap 307 — verdade única dos chamados e do seguro (17/12/2026).
-- Pré-requisito: migration 0021.
-- Idempotente: pode rodar mais de uma vez sem duplicar itens/linha do tempo.
-- Não envia nada, não gera acesso/convite/cobrança e mantém envio desligado.
-- O PDF da apólice é anexado pela tela Seguros (bucket privado "apolices");
-- este SQL não inventa caminho de arquivo nem pagamento.

begin;

update public.config_lembretes set geral_ativo = false;

-- 1) Porto Seguro — agendado seg 21/12/2026, 12h–16h.
update public.chamados set
  titulo = 'Descarga do banheiro',
  descricao = 'Descarga do banheiro para verificação/reparo pelo técnico da Porto Seguro.',
  status = 'aguardando_retorno',
  status_acompanhamento = 'agendado',
  destino_acompanhamento = 'porto',
  responsavel_encaminhamento = 'proprietario_porto_assistencia',
  contato_responsavel = 'Corretora Laura — Porto Seguro',
  protocolo_externo = null,
  data_agendamento = '2026-12-21 12:00:00-03'::timestamptz,
  proximo_passo = 'Técnico da Porto Seguro em 21/12/2026, das 12h às 16h',
  data_proximo_passo = '2026-12-21',
  observacao_acompanhamento = 'Agendado via corretora Laura, com autorização do proprietário. Protocolo externo não informado. Administração só registra e direciona.',
  updated_at = now()
where protocolo = 'AP307-20261214-01';

-- Chamado 02 era sifão + armário juntos. Ele fica só com o sifão (Porto);
-- a mancha do armário vira item de registro separado, abaixo.
update public.chamados set
  titulo = 'Sifão da cozinha',
  descricao = 'Vazamento no sifão da pia da cozinha para verificação/reparo pelo técnico da Porto Seguro. A mancha/umidade do armário é item separado de registro.',
  status = 'aguardando_retorno',
  status_acompanhamento = 'agendado',
  destino_acompanhamento = 'porto',
  responsavel_encaminhamento = 'proprietario_porto_assistencia',
  contato_responsavel = 'Corretora Laura — Porto Seguro',
  protocolo_externo = null,
  data_agendamento = '2026-12-21 12:00:00-03'::timestamptz,
  proximo_passo = 'Técnico da Porto Seguro em 21/12/2026, das 12h às 16h',
  data_proximo_passo = '2026-12-21',
  observacao_acompanhamento = 'Agendado via corretora Laura, com autorização do proprietário. Protocolo externo não informado. Mancha do armário separada como registro.',
  updated_at = now()
where protocolo = 'AP307-20261214-02';

update public.chamados set
  titulo = 'Sifão e flexíveis do banheiro',
  descricao = 'Sifão e flexíveis do gabinete do banheiro para verificação/reparo pelo técnico da Porto Seguro.',
  status = 'aguardando_retorno',
  status_acompanhamento = 'agendado',
  destino_acompanhamento = 'porto',
  responsavel_encaminhamento = 'proprietario_porto_assistencia',
  contato_responsavel = 'Corretora Laura — Porto Seguro',
  protocolo_externo = null,
  data_agendamento = '2026-12-21 12:00:00-03'::timestamptz,
  proximo_passo = 'Técnico da Porto Seguro em 21/12/2026, das 12h às 16h',
  data_proximo_passo = '2026-12-21',
  observacao_acompanhamento = 'Agendado via corretora Laura, com autorização do proprietário. Protocolo externo não informado.',
  updated_at = now()
where protocolo = 'AP307-20261214-08';

insert into public.chamados (
  contrato_id, protocolo, tipo, titulo, descricao, prioridade, status,
  responsavel_lei, origem, responsavel_encaminhamento, item_numero,
  data_registro, laudo_id, destino_acompanhamento, contato_responsavel,
  data_agendamento, observacao_acompanhamento, status_acompanhamento,
  proximo_passo, data_proximo_passo, updated_at
)
select contrato_id, 'AP307-20261214-09', 'manutencao',
  'Verificar vazamentos no apartamento',
  'Verificação de vazamentos no apartamento pelo técnico da Porto Seguro.',
  prioridade, 'aguardando_retorno', responsavel_lei, origem,
  'proprietario_porto_assistencia', 9, data_registro, laudo_id,
  'porto', 'Corretora Laura — Porto Seguro',
  '2026-12-21 12:00:00-03'::timestamptz,
  'Agendado via corretora Laura, com autorização do proprietário. Protocolo externo não informado.',
  'agendado', 'Técnico da Porto Seguro em 21/12/2026, das 12h às 16h',
  '2026-12-21', now()
from public.chamados
where protocolo = 'AP307-20261214-02'
on conflict (protocolo) do update set
  titulo = excluded.titulo,
  descricao = excluded.descricao,
  status = excluded.status,
  status_acompanhamento = excluded.status_acompanhamento,
  destino_acompanhamento = excluded.destino_acompanhamento,
  responsavel_encaminhamento = excluded.responsavel_encaminhamento,
  contato_responsavel = excluded.contato_responsavel,
  protocolo_externo = null,
  data_agendamento = excluded.data_agendamento,
  observacao_acompanhamento = excluded.observacao_acompanhamento,
  proximo_passo = excluded.proximo_passo,
  data_proximo_passo = excluded.data_proximo_passo,
  updated_at = now();

-- 2) Mancha do armário: registro separado, já constava na vistoria.
insert into public.chamados (
  contrato_id, protocolo, tipo, titulo, descricao, prioridade, status,
  responsavel_lei, origem, responsavel_encaminhamento, item_numero,
  data_registro, laudo_id, destino_acompanhamento,
  observacao_acompanhamento, status_acompanhamento, proximo_passo,
  data_proximo_passo, updated_at
)
select contrato_id, 'AP307-20261214-02B', 'vistoria',
  'Mancha/umidade do armário da cozinha — registro',
  'Mancha/umidade do armário da pia da cozinha já constava na vistoria/laudo. Item só de registro, separado do sifão da cozinha.',
  'baixa', 'fechado', responsavel_lei, origem, 'somente_registro', 2,
  data_registro, laudo_id, 'registro',
  'Registro na vistoria. Não é item Porto; o sifão da cozinha é o item Porto separado.',
  'concluido', null, null, now()
from public.chamados
where protocolo = 'AP307-20261214-02'
on conflict (protocolo) do update set
  titulo = excluded.titulo,
  descricao = excluded.descricao,
  status = excluded.status,
  status_acompanhamento = excluded.status_acompanhamento,
  destino_acompanhamento = excluded.destino_acompanhamento,
  responsavel_encaminhamento = excluded.responsavel_encaminhamento,
  observacao_acompanhamento = excluded.observacao_acompanhamento,
  proximo_passo = null,
  data_proximo_passo = null,
  data_agendamento = null,
  updated_at = now();

-- 3) Parede e refluxo: síndico/condomínio, zelador acionado pela Suelyn.
update public.chamados set
  titulo = 'Parede do quarto — infiltração pelo lado de fora',
  descricao = 'Parede do quarto descascando por umidade/infiltração pelo lado de fora, para verificação do condomínio.',
  status = 'aguardando_retorno',
  status_acompanhamento = 'em_andamento',
  destino_acompanhamento = 'sindico',
  responsavel_encaminhamento = 'condominio_sindico_via_proprietario',
  contato_responsavel = 'Zelador Rafael, via portaria',
  data_agendamento = null,
  proximo_passo = 'Aguardando a inquilina acionar o zelador Rafael via portaria',
  data_proximo_passo = null,
  observacao_acompanhamento = 'Síndico orientou a própria inquilina a acionar o zelador Rafael via portaria. Administração só registra.',
  updated_at = now()
where protocolo = 'AP307-20261214-03';

update public.chamados set
  titulo = 'Refluxo/borbulha do cano da máquina de lavar',
  descricao = 'Refluxo/borbulha no cano da máquina de lavar, para verificação do condomínio.',
  status = 'aguardando_retorno',
  status_acompanhamento = 'em_andamento',
  destino_acompanhamento = 'sindico',
  responsavel_encaminhamento = 'condominio_sindico_via_proprietario',
  contato_responsavel = 'Zelador Rafael, via portaria',
  data_agendamento = null,
  proximo_passo = 'Aguardando a inquilina acionar o zelador Rafael via portaria',
  data_proximo_passo = null,
  observacao_acompanhamento = 'Síndico orientou a própria inquilina a acionar o zelador Rafael via portaria. Administração só registra.',
  updated_at = now()
where protocolo = 'AP307-20261214-05';

-- 4) Armário novo + pisos: proprietário, 28/12 aguardando período.
update public.chamados set
  titulo = 'Instalação do armário novo e retirada dos pisos soltos',
  descricao = 'Instalação do armário novo pelo montador Madeira Madeira e retirada dos pisos soltos, por conta/agendamento do proprietário.',
  status = 'aguardando_retorno',
  status_acompanhamento = 'em_andamento',
  destino_acompanhamento = 'proprietario',
  responsavel_encaminhamento = 'proprietario',
  contato_responsavel = 'Proprietário Claudio / montador Madeira Madeira',
  data_agendamento = null,
  proximo_passo = 'Aguardando a inquilina confirmar o período de 28/12/2026',
  data_proximo_passo = '2026-12-28',
  observacao_acompanhamento = 'Data de 28/12/2026 aguardando confirmação do período pela inquilina. 18/12/2026 não é mais opção. Proprietário agenda; administração só registra.',
  updated_at = now()
where protocolo = 'AP307-20261214-07';

-- 5) Chão e campainha: só registro.
update public.chamados set
  titulo = 'Chão de madeira estufado — registro',
  status = 'fechado',
  status_acompanhamento = 'concluido',
  destino_acompanhamento = 'registro',
  responsavel_encaminhamento = 'somente_registro',
  data_agendamento = null,
  proximo_passo = null,
  data_proximo_passo = null,
  observacao_acompanhamento = 'Só registro na vistoria/laudo.',
  updated_at = now()
where protocolo = 'AP307-20261214-04';

update public.chamados set
  titulo = 'Campainha inexistente, interfone funcionando — registro',
  status = 'fechado',
  status_acompanhamento = 'concluido',
  destino_acompanhamento = 'registro',
  responsavel_encaminhamento = 'somente_registro',
  data_agendamento = null,
  proximo_passo = null,
  data_proximo_passo = null,
  observacao_acompanhamento = 'Só registro/esclarecimento na vistoria. Interfone funcionando.',
  updated_at = now()
where protocolo = 'AP307-20261214-06';

-- Prazo de apontamentos encerrado em 17/12/2026; itens seguem nos chamados.
update public.laudos_vistoria set
  contestacao_status = 'encerrada',
  updated_at = now()
where contrato_id in (
  select contrato_id from public.chamados where protocolo = 'AP307-20261214-01'
)
and tipo = 'entrada';

-- Seguro: mesmo estado em todas as telas. Não marca pago.
update public.seguros set
  segurada_nome = 'Suelyn Damaceno da Silva',
  status_pagamento = 'nao_pago',
  vencimento_premio = '2026-12-20',
  premio = 259.08,
  inicio_vigencia = '2026-12-09',
  fim_vigencia = '2027-12-09',
  data_renovacao = '2027-12-09',
  observacao = 'Segurada: Suelyn Damaceno da Silva. Boleto único de R$ 259,08, venc. 20/12/2026, NÃO PAGO. Só marcar como pago com comprovante.'
where numero_apolice = '114 76 04153485';

-- Linha do tempo da reorganização, sem duplicar ao rodar de novo.
insert into public.chamado_mensagens (
  chamado_id, autor_nome, mensagem, tipo_evento, status_acompanhamento, data_evento
)
select c.id, 'Administração',
  case c.protocolo
    when 'AP307-20261214-02' then 'Reorganizado em 17/12/2026: sifão da cozinha separado da mancha do armário. Sifão é Porto, agendado para 21/12/2026, 12h–16h.'
    when 'AP307-20261214-02B' then 'Reorganizado em 17/12/2026: mancha/umidade do armário separada do sifão e mantida só como registro da vistoria.'
    when 'AP307-20261214-07' then 'Reorganizado em 17/12/2026: instalação do armário novo e retirada dos pisos soltos com o proprietário em 28/12/2026, aguardando a inquilina confirmar o período.'
    else 'Reorganizado em 17/12/2026 conforme responsável e status atuais.'
  end,
  'acompanhamento', c.status_acompanhamento, now()
from public.chamados c
where c.protocolo like 'AP307-20261214-%'
  and not exists (
    select 1 from public.chamado_mensagens m
    where m.chamado_id = c.id
      and m.mensagem like 'Reorganizado em 17/12/2026%'
  );

commit;

-- Conferência rápida (somente leitura):
-- select protocolo, titulo, status_acompanhamento, destino_acompanhamento,
--        data_agendamento, proximo_passo, data_proximo_passo
-- from public.chamados where protocolo like 'AP307-20261214-%'
-- order by destino_acompanhamento, protocolo;
-- select numero_apolice, segurada_nome, status_pagamento, vencimento_premio,
--        premio, arquivo, nome_arquivo
-- from public.seguros where numero_apolice = '114 76 04153485';
-- select geral_ativo from public.config_lembretes;
