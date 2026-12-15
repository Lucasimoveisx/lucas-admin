-- Ap 307 Algodoeiro — laudo de entrada/saída, contestação e manutenção
-- Rodar no SQL Editor DEPOIS da migration 0015. Idempotente: pode rodar
-- mais de uma vez sem duplicar (laudo por contrato+tipo; chamado por
-- protocolo). NÃO cria cobrança, convite, notificação ou envio.
-- Envio geral continua DESLIGADO e lembretes do contrato desligados.
--
-- PDFs que o agente principal ainda precisa subir pela tela Anexos
-- (vinculados ao contrato de locação da Suelyn):
--   termo        -> Termo_Cauc_a_o_e_chaves_pdf.pdf (assinado, 4 págs.)
--   laudo_entrada-> C2950BB2-8250-428B-B3BF-0F5F68ACC643-Vistoria
--                   Entrada 18 Algodoeiro Apto 307 19MB pdf-D4Sign.pdf
-- Depois do upload, este seed vincula os anexos ao laudo de entrada
-- pelo tipo/nome (rodar de novo é seguro).

do $$
declare
  v_imovel_id bigint;
  v_locacao_id bigint;
  v_laudo_entrada_id bigint;
  v_anexo_laudo_id bigint;
begin
  -- Trava de segurança pedida por Lucas: nada sai para a Suelyn.
  update public.config_lembretes set geral_ativo = false;

  select id into v_imovel_id
  from public.imoveis
  where matricula = '142880' or titulo ilike '%Ap. 307%Algodoeiro%'
  order by id limit 1;
  if v_imovel_id is null then
    raise exception 'Ap 307 não encontrado: rode antes a seed ap307-suelyn-2026-12-14.sql';
  end if;

  select id into v_locacao_id
  from public.contratos
  where imovel_id = v_imovel_id and tipo = 'locacao' and inicio = date '2026-12-12'
  order by id limit 1;
  if v_locacao_id is null then
    raise exception 'Contrato de locação do Ap 307 não encontrado';
  end if;

  update public.contratos set lembretes_ativos = false where id = v_locacao_id;

  -- Anexo do laudo de entrada, se já tiver sido subido pela tela.
  select id into v_anexo_laudo_id
  from public.anexos_contrato
  where contrato_id = v_locacao_id
    and (tipo_documento = 'laudo_entrada'
         or nome_arquivo ilike '%Vistoria Entrada 18 Algodoeiro Apto 307%D4Sign%')
  order by id desc limit 1;

  -- ------------------------------------------------ laudo de ENTRADA
  insert into public.laudos_vistoria (
    contrato_id, imovel_id, tipo, numero, data_vistoria, data_assinatura,
    status, prazo_contestacao, contestacao_recebida_em, contestacao_status,
    itens_contestados, observacao, anexo_id, updated_at
  ) values (
    v_locacao_id, v_imovel_id, 'entrada', '18',
    date '2026-12-09', date '2026-12-12',
    'contestado', date '2026-12-17', date '2026-12-14', 'recebida',
    'Lista da locatária recebida em 14/12/2026 (7 itens): 1) descarga com pressão fraca/quebra interna; 2) armário da pia da cozinha com umidade/mofo e sifão com vazamento interno; 3) pintura do quarto da direita descascando (parede da janela e parede do box); 4) piso de madeira estufado na entrada do banheiro; 5) refluxo no escoamento da máquina de lavar; 6) campainha inexistente/não funciona; 7) pisos grandes soltos embaixo da pia da cozinha para retirar. Classificação completa nos chamados AP307-20261214-01 a 07.',
    'Vistoria de entrada em 09/12/2026; laudo nº 18 assinado no D4Sign (Claudio e Laís em 11/12, Suelyn em 11/12, Lucas em 12/12). Chaves entregues em 12/12/2026. Contestação dentro do prazo contratual de 5 dias corridos, até 17/12/2026. Administração só recepciona, classifica e encaminha; não executa, não acompanha prestador e não compra peças.',
    v_anexo_laudo_id, now()
  )
  on conflict (contrato_id, tipo) do update set
    imovel_id = excluded.imovel_id,
    numero = excluded.numero,
    data_vistoria = excluded.data_vistoria,
    data_assinatura = excluded.data_assinatura,
    status = excluded.status,
    prazo_contestacao = excluded.prazo_contestacao,
    contestacao_recebida_em = excluded.contestacao_recebida_em,
    contestacao_status = excluded.contestacao_status,
    itens_contestados = excluded.itens_contestados,
    observacao = excluded.observacao,
    anexo_id = coalesce(excluded.anexo_id, public.laudos_vistoria.anexo_id),
    updated_at = now()
  returning id into v_laudo_entrada_id;

  -- ------------------------------------------------- laudo de SAÍDA
  -- Campo separado, vazio/futuro e editável para anexar na saída.
  insert into public.laudos_vistoria (
    contrato_id, imovel_id, tipo, status, contestacao_status, observacao
  ) values (
    v_locacao_id, v_imovel_id, 'saida', 'pendente', 'nao_recebida',
    'Laudo de saída ainda não realizado. Preencher e anexar o PDF na entrega do imóvel, comparando com o laudo de entrada nº 18.'
  )
  on conflict (contrato_id, tipo) do nothing;

  -- -------------------------------------- manutenção / contestação
  -- 7 itens da Suelyn + ponto extra do proprietário (flexível banheiro).
  insert into public.chamados (
    contrato_id, protocolo, tipo, titulo, descricao, prioridade, status,
    responsavel_lei, canal, origem, responsavel_encaminhamento,
    item_numero, data_registro, laudo_id
  ) values
  (v_locacao_id, 'AP307-20261214-01', 'manutencao',
   'Descarga do vaso com pressão fraca',
   'Relato da locatária em 14/12/2026: descarga quebrada por dentro da caixa, pressão fraca impedindo a descida dos dejetos nº 2. No laudo nº 18 a descarga foi testada com água limpa e funcionou normal, sem vazamento — defeito só aparece no uso real; registrado dentro do prazo de contestação (até 17/12/2026). Encaminhamento com ok do Claudio: assistência hidráulica da Porto Seguro, mão de obra pela Porto; peça, se necessária, comprada pelo proprietário com retorno para troca. Horário direto com a moradora. Administração só recepciona, classifica e encaminha.',
   'urgente', 'direcionado', 'locador', 'contestacao_laudo', 'contestacao_laudo',
   'proprietario_porto_assistencia', 1, date '2026-12-14', v_laudo_entrada_id),
  (v_locacao_id, 'AP307-20261214-02', 'manutencao',
   'Armário da pia da cozinha e sifão',
   'Relato em 14/12/2026: armário branco com marcas de umidade/mofo e mangueira do sifão com vazamento interno. Mancha já consta no laudo nº 18; na vistoria, torneira aberta por tempo prolongado sem vazamento apresentado. Mesma visita da Porto confirma o sifão: mão de obra pela Porto, peça por conta do proprietário se necessária. Se confirmar vazamento ativo, chamado ao locador; se não, fica só a mancha antiga registrada.',
   'urgente', 'direcionado', 'locador', 'contestacao_laudo', 'contestacao_laudo',
   'proprietario_porto_assistencia', 2, date '2026-12-14', v_laudo_entrada_id),
  (v_locacao_id, 'AP307-20261214-03', 'manutencao',
   'Pintura descascando no quarto da direita (duas paredes)',
   'Relato em 14/12/2026: tinta descascando por umidade, lado esquerdo da janela. Já registrado no laudo nº 18. São duas paredes: a da janela, mais descascada e divisória com a parte externa, e a do box do banheiro. Antes de qualquer reparo, síndico observa/acompanha para verificar a origem. Claudio já reclamou ao síndico: histórico de vazamento interno antigo, condomínio arruma a parte externa quando parar de chover. Acionamento formal do condomínio é do proprietário; administração só passa os pontos.',
   'alta', 'direcionado', 'locador', 'contestacao_laudo', 'contestacao_laudo',
   'condominio_sindico_via_proprietario', 3, date '2026-12-14', v_laudo_entrada_id),
  (v_locacao_id, 'AP307-20261214-04', 'manutencao',
   'Piso de madeira estufado na entrada do banheiro',
   'Relato em 14/12/2026: chão de madeira estufado, provavelmente lavagem antiga. Já consta no laudo nº 18: soleira levemente estufada e porta do banheiro com leve estufamento. Não está solto, não impede o uso, só pouco desnivelado. Só registro, sem reparo agora; protege locatária na saída e proprietário quanto à condição de entrada.',
   'baixa', 'fechado', 'locador', 'contestacao_laudo', 'contestacao_laudo',
   'somente_registro', 4, date '2026-12-14', v_laudo_entrada_id),
  (v_locacao_id, 'AP307-20261214-05', 'manutencao',
   'Refluxo no escoamento da máquina de lavar',
   'Relato em 14/12/2026: água da máquina da vizinha voltando e borbulhando pelo buraco da mangueira, impedindo instalar a máquina. Cano testado na vistoria sem entupimento; refluxo indica prumada do prédio/condomínio. Acionamento do síndico é do proprietário, na mesma ida da parede (item 3). Locatária orientada a não instalar a máquina até resolver.',
   'urgente', 'direcionado', 'locador', 'contestacao_laudo', 'contestacao_laudo',
   'condominio_sindico_via_proprietario', 5, date '2026-12-14', v_laudo_entrada_id),
  (v_locacao_id, 'AP307-20261214-06', 'manutencao',
   'Campainha inexistente — canal é o interfone',
   'Relato em 14/12/2026: campainha não funciona, aparentemente sem parte interna. Conferência: no hall não há campainha, espelho fechado; interfone Intelbras testado e funcionando no laudo nº 18. Não é defeito: canal de chamada é o interfone. Instalar campainha é decisão do proprietário, sem urgência. Só registro/orientação.',
   'baixa', 'fechado', 'locador', 'contestacao_laudo', 'contestacao_laudo',
   'proprietario_decisao_sem_urgencia', 6, date '2026-12-14', v_laudo_entrada_id),
  (v_locacao_id, 'AP307-20261214-07', 'manutencao',
   'Retirar pisos grandes soltos embaixo da pia da cozinha',
   'Pedido da locatária em 14/12/2026: retirar alguns pisos grandes guardados embaixo da pia da cozinha. Não é defeito. Combinar horário único com o proprietário, preferencialmente junto da entrega do armário/montador ou no fim de semana; confirmar se retira ou guarda como reserva. Administração só organiza o horário; retirada é do proprietário.',
   'media', 'aguardando_retorno', 'locador', 'contestacao_laudo', 'contestacao_laudo',
   'proprietario', 7, date '2026-12-14', v_laudo_entrada_id),
  (v_locacao_id, 'AP307-20261214-08', 'manutencao',
   'Flexível do gabinete do banheiro gotejando (ponto do proprietário)',
   'Ponto extra relatado pelo Claudio em áudio de 14/12/2026, não é contestação da locatária: flexível do gabinete novo do banheiro gotejando, madeira umedecida/inchada. Verificar na mesma visita da Porto (descarga + sifão da cozinha + flexível), mão de obra pela Porto e peça por conta do proprietário se necessária.',
   'alta', 'direcionado', 'locador', 'proprietario', 'proprietario',
   'proprietario_porto_assistencia', 8, date '2026-12-14', v_laudo_entrada_id)
  on conflict (protocolo) do update set
    contrato_id = excluded.contrato_id,
    tipo = excluded.tipo,
    titulo = excluded.titulo,
    descricao = excluded.descricao,
    prioridade = excluded.prioridade,
    status = excluded.status,
    responsavel_lei = excluded.responsavel_lei,
    canal = excluded.canal,
    origem = excluded.origem,
    responsavel_encaminhamento = excluded.responsavel_encaminhamento,
    item_numero = excluded.item_numero,
    data_registro = excluded.data_registro,
    laudo_id = excluded.laudo_id;
end $$;

-- Conferência rápida (não altera nada):
select l.tipo, l.numero, l.data_vistoria, l.data_assinatura, l.status,
       l.prazo_contestacao, l.contestacao_recebida_em, l.contestacao_status,
       (l.anexo_id is not null) as tem_anexo
from public.laudos_vistoria l
join public.imoveis i on i.id = l.imovel_id
where i.matricula = '142880'
order by l.tipo;

select protocolo, item_numero, titulo, prioridade, status,
       responsavel_lei, responsavel_encaminhamento, data_registro
from public.chamados
where protocolo like 'AP307-20261214-%'
order by item_numero;

-- -------------------------------------- contas e espaços do Ap 307
-- Registros de controle, sem inventar pagamento e sem gerar cobrança.
do $$
declare
  v_imovel_id bigint;
  v_locacao_id bigint;
begin
  update public.config_lembretes set geral_ativo = false;
  select id into v_imovel_id from public.imoveis
  where matricula = '142880' or titulo ilike '%Ap. 307%Algodoeiro%'
  order by id limit 1;
  select id into v_locacao_id from public.contratos
  where imovel_id = v_imovel_id and tipo = 'locacao' and inicio = date '2026-12-12'
  order by id limit 1;
  if v_locacao_id is null then
    raise exception 'Contrato de locação do Ap 307 não encontrado para as contas';
  end if;
  update public.contratos set lembretes_ativos = false where id = v_locacao_id;

  -- Energia nov/2026: consumo zero, NÃO RECEBER, vai para conta futura.
  if exists (select 1 from public.contas_consumo
             where contrato_id = v_locacao_id and tipo = 'luz' and competencia = '2026-11') then
    update public.contas_consumo set
      concessionaria = 'CPFL', valor_total = 40.23,
      vencimento = date '2026-12-14', status = 'nao_receber',
      parte_inquilina = 0, parte_proprietario = 0,
      observacao = 'Energia nov/2026, consumo 0 kWh, marcada NÃO RECEBER — valor em conta futura, sem acréscimo. Período anterior à entrada da Suelyn; não cobrar dela agora. Medidor na vistoria de entrada: 20003 kWh em 09/12/2026.'
    where contrato_id = v_locacao_id and tipo = 'luz' and competencia = '2026-11';
  else
    insert into public.contas_consumo (
      contrato_id, tipo, concessionaria, valor_total, competencia,
      vencimento, status, parte_inquilina, parte_proprietario, observacao
    ) values (
      v_locacao_id, 'luz', 'CPFL', 40.23, '2026-11',
      date '2026-12-14', 'nao_receber', 0, 0,
      'Energia nov/2026, consumo 0 kWh, marcada NÃO RECEBER — valor em conta futura, sem acréscimo. Período anterior à entrada da Suelyn; não cobrar dela agora. Medidor na vistoria de entrada: 20003 kWh em 09/12/2026.'
    );
  end if;

  -- Contas de controle em Documentos & Relatórios (sem arquivo ainda).
  insert into public.documentos_financeiros (contrato_id, competencia, tipo, descricao, valor, data)
  select v_locacao_id, v.competencia, 'conta', v.descricao, v.valor, v.data
  from (values
    ('2026-12', 'Condomínio dez/2026 — boleto R$ 415,87 venc. 10/12/2026 (Mercurio). Parte da Suelyn 12–31/12: R$ 268,30; parte do Claudio: R$ 147,57. Pagamento do boleto vencido pendente de confirmação com o Claudio — não considerar pago. Cadastro ainda em nome de Elisa Ferreira Santana: atualizar para Claudio, Suelyn como moradora. Condomínio vence dia 10; reembolso da parte ordinária junto do aluguel dia 12, com demonstrativo 5 dias úteis antes.', 415.87, date '2026-12-10'),
    ('2026-11', 'Energia CPFL nov/2026 — R$ 40,23, consumo 0 kWh, NÃO RECEBER (valor em conta futura, sem acréscimo). Não cobrar da Suelyn.', 40.23, date '2026-12-14'),
    ('2027-02', 'IPTU — 10 parcelas de fev a nov, R$ 60,00 cada (R$ 600/ano); jan e dez sem parcela. Primeira parcela em fev/2027 junto do aluguel/encargos, com demonstrativo. Registrar por escrito com as partes.', 60.00, date '2027-02-12'),
    ('2026-12', 'Seguro Porto Residência — prêmio R$ 259,08, boleto único venc. 20/12/2026, apólice 114 76 04153485, vigência 09/12/2026 a 09/12/2027. Valor já transferido pela Suelyn a Lucas; aguardando boleto atualizado/sem juros da Porto para pagar e enviar comprovante. Pagamento ainda não confirmado.', 259.08, date '2026-12-20'),
    ('2026-12', 'Caução R$ 5.460,00 em poupança do Claudio — depositados R$ 1.460 em 12/12 e R$ 2.000 confirmados em 14/12 (total R$ 3.460). Conferir o Pix final de R$ 2.000 previsto para 15/12 antes de considerar integralizada. Lucas não recebe, custodia nem repassa a caução.', 5460.00, date '2026-12-15')
  ) as v(competencia, descricao, valor, data)
  where not exists (
    select 1 from public.documentos_financeiros d
    where d.contrato_id = v_locacao_id and d.competencia = v.competencia
      and left(d.descricao, 24) = left(v.descricao, 24)
  );
end $$;

select competencia, left(descricao, 70) as conta, valor, data
from public.documentos_financeiros
where contrato_id in (
  select c.id from public.contratos c
  join public.imoveis i on i.id = c.imovel_id
  where i.matricula = '142880' and c.tipo = 'locacao'
)
order by data;
