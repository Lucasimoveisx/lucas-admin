-- Ap 307 — histórico inicial somente com fatos já registrados.
-- Rodar depois da migration 0016. Idempotente por chave_unica.
-- Não cria cobrança, convite, notificação ou envio; envio segue desligado.

do $$
declare
  v_imovel_id bigint;
  v_locacao_id bigint;
begin
  update public.config_lembretes set geral_ativo = false;
  select id into v_imovel_id from public.imoveis
  where matricula = '142880' or titulo ilike '%Ap. 307%Algodoeiro%'
  order by id limit 1;
  if v_imovel_id is null then raise exception 'Ap 307 não encontrado'; end if;
  select id into v_locacao_id from public.contratos
  where imovel_id = v_imovel_id and tipo = 'locacao' and inicio = date '2026-12-12'
  order by id limit 1;
  update public.contratos set lembretes_ativos = false where imovel_id = v_imovel_id;

  insert into public.auditoria (
    acao, entidade, entidade_id, detalhe, imovel_id, contrato_id,
    data_evento, titulo, origem, chave_unica
  ) values
  ('registrar','laudos_vistoria',null,'Vistoria de entrada do Ap. 307 realizada; medidor de energia 20003 kWh.',v_imovel_id,v_locacao_id,date '2026-12-09','Vistoria de entrada realizada','registro_real','ap307-hist-vistoria-20261209'),
  ('registrar','seguros',null,'Porto Residência Habitual, apólice 114 76 04153485, vigência a partir das 24h de 09/12/2026; prêmio R$ 259,08.',v_imovel_id,v_locacao_id,date '2026-12-09','Seguro residencial registrado','registro_real','ap307-hist-seguro-20261209'),
  ('registrar','documentos_financeiros',null,'Boleto de condomínio de dez/2026: R$ 415,87, vencimento 10/12/2026. Parte da Suelyn (12–31/12) R$ 268,30; parte do Claudio R$ 147,57. Pagamento pendente de confirmação com o Claudio.',v_imovel_id,v_locacao_id,date '2026-12-10','Conta de condomínio registrada','registro_real','ap307-hist-condominio-20261210'),
  ('registrar','laudos_vistoria',null,'Laudo de entrada nº 18 assinado no D4Sign; chaves entregues à locatária.',v_imovel_id,v_locacao_id,date '2026-12-12','Laudo assinado e chaves entregues','registro_real','ap307-hist-chaves-20261212'),
  ('registrar','contratos',v_locacao_id,'Locação iniciada em 12/12/2026, aluguel R$ 1.820,00, vencimento dia 12; administração e intermediação também registradas. Pagamento direto ao proprietário; administração sem custódia de valores.',v_imovel_id,v_locacao_id,date '2026-12-12','Contratos iniciados','registro_real','ap307-hist-contratos-20261212'),
  ('registrar','documentos_financeiros',null,'Caução de R$ 5.460,00: R$ 1.460,00 depositados em 12/12/2026 na poupança do proprietário, conforme termo de complementação.',v_imovel_id,v_locacao_id,date '2026-12-12','Caução parcial depositada','registro_real','ap307-hist-caucao-20261212'),
  ('registrar','documentos_financeiros',null,'Pix de R$ 2.000,00 da caução confirmado em 14/12/2026; total confirmado R$ 3.460,00, restando conferir R$ 2.000,00 previstos para 15/12/2026.',v_imovel_id,v_locacao_id,date '2026-12-14','Complemento da caução confirmado','registro_real','ap307-hist-caucao-20261214'),
  ('registrar','laudos_vistoria',null,'Lista de 7 itens recebida da locatária dentro do prazo de contestação até 17/12/2026; itens classificados como manutenção nos chamados AP307-20261214-01 a 07, mais flexível do banheiro no item 08.',v_imovel_id,v_locacao_id,date '2026-12-14','Contestação do laudo recebida','registro_real','ap307-hist-contestacao-20261214'),
  ('registrar','chamados',null,'Urgentes: descarga, sifão da cozinha e refluxo da máquina. Parede e refluxo dependem de condomínio/síndico via proprietário; descarga, sifão e flexível via assistência Porto com ok do proprietário. Administração só recepciona, classifica e encaminha.',v_imovel_id,v_locacao_id,date '2026-12-14','Manutenções classificadas e encaminhadas','registro_real','ap307-hist-manutencao-20261214'),
  ('registrar','contas_consumo',null,'Energia CPFL de nov/2026: R$ 40,23, consumo 0 kWh, marcada NÃO RECEBER e sem cobrança à locatária.',v_imovel_id,v_locacao_id,date '2026-12-14','Conta de energia registrada como não receber','registro_real','ap307-hist-energia-20261214'),
  ('registrar','documentos_financeiros',null,'IPTU registrado em 10 parcelas de fev a nov, R$ 60,00 cada; janeiro e dezembro sem parcela.',v_imovel_id,v_locacao_id,date '2026-12-14','Calendário de IPTU registrado','registro_real','ap307-hist-iptu-20261214')
  on conflict (chave_unica) where chave_unica is not null do update set
    detalhe = excluded.detalhe,
    imovel_id = excluded.imovel_id,
    contrato_id = excluded.contrato_id,
    data_evento = excluded.data_evento,
    titulo = excluded.titulo,
    origem = excluded.origem;
end $$;

select data_evento, titulo, detalhe, origem
from public.auditoria
where chave_unica like 'ap307-hist-%'
order by data_evento, id;
