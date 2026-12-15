-- Ap 307 Algodoeiro — cadastro real inicial (idempotente)
-- Rodar no SQL Editor do Supabase DEPOIS da migration 0014.
-- Pode rodar mais de uma vez: reutiliza imóvel/contratos/apólice.
-- NÃO cria cobrança, convite, notificação ou envio. Lembretes desligados.

do $$
declare
  v_imovel_id bigint;
  v_locacao_id bigint;
  v_administracao_id bigint;
  v_intermediacao_id bigint;
  v_codigo text;
begin
  -- Trava de segurança pedida por Lucas: nada sai para a Suelyn.
  update public.config_lembretes set geral_ativo = false;

  select id into v_imovel_id
  from public.imoveis
  where matricula = '142880'
     or titulo ilike '%Ap. 307%Algodoeiro%'
  order by id
  limit 1;

  if v_imovel_id is null then
    insert into public.imoveis (
      proprietario_nome, titulo, tipo, endereco, cidade, uf, cep,
      area_privativa, vagas_garagem, aluguel, condominio,
      condominio_dia_vencimento, iptu_mensal, iptu_meses,
      iptu_parcela_a_confirmar, matricula, status, observacao
    ) values (
      'Claudio Cantoni e Laís Letícia Martins Cantoni',
      'Ap. 307 — Bloco 01 — Residencial Algodoeiro (Reserva do Japy)',
      'apartamento',
      'Av. Reserva do Japy, 111, Ap. 307, Bloco 01',
      'Jundiaí', 'SP', '13211-772',
      52.10, 1, 1820.00, 415.87,
      10, 60.00, array[2,3,4,5,6,7,8,9,10,11],
      false, '142880', 'alugado',
      'Condomínio real de dez/2026: R$ 415,87, vencimento dia 10; atualizar mensalmente pelo demonstrativo. IPTU: 10 parcelas de fev a nov, R$ 60 cada; jan/dez sem parcela. Cadastro do condomínio ainda aparecia em nome de Elisa Ferreira Santana na Mercurio — atualizar para Claudio, com Suelyn como moradora.'
    )
    returning id into v_imovel_id;
  else
    update public.imoveis set
      proprietario_nome = 'Claudio Cantoni e Laís Letícia Martins Cantoni',
      titulo = 'Ap. 307 — Bloco 01 — Residencial Algodoeiro (Reserva do Japy)',
      tipo = 'apartamento',
      endereco = 'Av. Reserva do Japy, 111, Ap. 307, Bloco 01',
      cidade = 'Jundiaí', uf = 'SP', cep = '13211-772',
      area_privativa = 52.10, vagas_garagem = 1,
      aluguel = 1820.00, condominio = 415.87,
      condominio_dia_vencimento = 10,
      iptu_mensal = 60.00, iptu_meses = array[2,3,4,5,6,7,8,9,10,11],
      iptu_parcela_a_confirmar = false,
      matricula = '142880', status = 'alugado'
    where id = v_imovel_id;
  end if;

  -- Locação ativa: chaves entregues em 12/12/2026.
  select id, codigo_portal into v_locacao_id, v_codigo
  from public.contratos
  where imovel_id = v_imovel_id and tipo = 'locacao' and inicio = date '2026-12-12'
  order by id limit 1;

  if v_locacao_id is null then
    v_codigo := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    insert into public.contratos (
      imovel_id, tipo, inquilino_nome, inquilino_email, locador_nome,
      inicio, fim, dia_vencimento, aluguel, indice, garantia, caucao_valor,
      taxa_admin_pct, taxa_a_partir_do_aluguel, alugueis_recebidos,
      codigo_portal, lembretes_ativos, status, observacao
    ) values (
      v_imovel_id, 'locacao', 'Suelyn Damaceno da Silva',
      'damacenosuelyn@gmail.com',
      'Claudio Cantoni e Laís Letícia Martins Cantoni',
      date '2026-12-12', date '2029-06-12', 12, 1820.00, 'ipca', 'caucao', 5460.00,
      10, 2, 0, v_codigo, false, 'ativo',
      'Chaves entregues em 12/12/2026. Primeiro aluguel integral em 12/01/2027. Pagamento direto ao Claudio; Lucas não recebe, custodia nem repassa aluguel, encargos ou caução. Caução R$ 5.460 em poupança do Claudio: R$ 1.460 em 12/12 + R$ 2.000 confirmados em 14/12; conferir o Pix final de R$ 2.000 previsto para 15/12 antes de considerar integralizada. Contestação do laudo até 17/12/2026.'
    ) returning id into v_locacao_id;
  else
    update public.contratos set
      inquilino_nome = 'Suelyn Damaceno da Silva',
      inquilino_email = 'damacenosuelyn@gmail.com',
      locador_nome = 'Claudio Cantoni e Laís Letícia Martins Cantoni',
      fim = date '2029-06-12', dia_vencimento = 12, aluguel = 1820.00,
      indice = 'ipca', garantia = 'caucao', caucao_valor = 5460.00,
      taxa_admin_pct = 10, taxa_a_partir_do_aluguel = 2,
      lembretes_ativos = false, status = 'ativo'
    where id = v_locacao_id;
  end if;

  -- Administração documental de Lucas (PF), taxa só do 2º aluguel.
  select id into v_administracao_id
  from public.contratos
  where imovel_id = v_imovel_id and tipo = 'administracao' and inicio = date '2026-12-12'
  order by id limit 1;

  if v_administracao_id is null then
    insert into public.contratos (
      imovel_id, tipo, inquilino_nome, inquilino_email, locador_nome,
      inicio, fim, dia_vencimento, aluguel, indice, garantia, caucao_valor,
      taxa_admin_pct, taxa_a_partir_do_aluguel, lembretes_ativos, status, observacao
    ) values (
      v_imovel_id, 'administracao', 'Suelyn Damaceno da Silva',
      'damacenosuelyn@gmail.com',
      'Claudio Cantoni e Laís Letícia Martins Cantoni',
      date '2026-12-12', date '2029-06-12', 12, 1820.00, 'ipca', 'caucao', 5460.00,
      10, 2, false, 'ativo',
      'Administração de Lucas de Almeida (PF, CRECI-SP 284997-F): controle documental, demonstrativos e encaminhamento de manutenção. Taxa de 10% (R$ 182/mês) somente a partir do segundo aluguel efetivamente recebido. Atendimento seg–sex, 9h–18h, sem plantão 24h. Vigência indeterminada desde as chaves, rescisão com 30 dias. Pendência no último registro: assinatura da Laís no ZapSign.'
    ) returning id into v_administracao_id;
  else
    update public.contratos set
      lembretes_ativos = false, status = 'ativo',
      taxa_admin_pct = 10, taxa_a_partir_do_aluguel = 2
    where id = v_administracao_id;
  end if;

  -- Intermediação da sociedade Laser, com Sérgio.
  select id into v_intermediacao_id
  from public.contratos
  where imovel_id = v_imovel_id and tipo = 'intermediacao' and inicio = date '2026-12-12'
  order by id limit 1;

  if v_intermediacao_id is null then
    insert into public.contratos (
      imovel_id, tipo, inquilino_nome, inquilino_email, locador_nome,
      inicio, fim, dia_vencimento, aluguel, indice, garantia, caucao_valor,
      taxa_admin_pct, taxa_a_partir_do_aluguel, lembretes_ativos, status, observacao
    ) values (
      v_imovel_id, 'intermediacao', 'Suelyn Damaceno da Silva',
      'damacenosuelyn@gmail.com',
      'Claudio Cantoni e Laís Letícia Martins Cantoni',
      date '2026-12-12', date '2029-06-12', 12, 1820.00, 'ipca', 'caucao', 5460.00,
      10, 2, false, 'ativo',
      'Intermediação da Laser Imóveis com Sérgio Carlos de Rezende (CRECI-SP 179.842-F). Valor único de R$ 1.820 no primeiro aluguel (12/01/2027). Divisão informada por Lucas: 60% Lucas (R$ 1.092) + R$ 150 de vistoria = R$ 1.242; Sérgio R$ 728. Divisão e vistoria ainda precisam ficar por escrito. Confirmar meio/assinaturas da intermediação.'
    ) returning id into v_intermediacao_id;
  else
    update public.contratos set lembretes_ativos = false, status = 'ativo'
    where id = v_intermediacao_id;
  end if;

  -- Vincula os PDFs já guardados na pasta da Suelyn, sem duplicar arquivos.
  update public.anexos_contrato set contrato_id = v_locacao_id
  where inquilino_nome ilike 'Suelyn Damaceno da Silva'
    and tipo_documento in ('locacao', 'termo', 'outro');
  update public.anexos_contrato set contrato_id = v_administracao_id
  where inquilino_nome ilike 'Suelyn Damaceno da Silva'
    and tipo_documento = 'administracao';
  update public.anexos_contrato set contrato_id = v_intermediacao_id
  where inquilino_nome ilike 'Suelyn Damaceno da Silva'
    and tipo_documento = 'intermediacao';

  -- Apólice Porto, sem arquivo por enquanto.
  if exists (select 1 from public.seguros where numero_apolice = '114 76 04153485') then
    update public.seguros set
      contrato_id = v_locacao_id, imovel_id = v_imovel_id,
      seguradora = 'Porto Seguro', tipo = 'residencial',
      cobertura = 'Porto Residência Habitual — proposta 11 87517216',
      premio = 259.08, inicio_vigencia = date '2026-12-09',
      fim_vigencia = date '2027-12-09', data_renovacao = date '2027-12-09',
      observacao = 'Segurada: Suelyn Damaceno da Silva. Vigência das 24h de 09/12/2026 às 24h de 09/12/2027. Boleto único de R$ 259,08 com vencimento em 20/12/2026; valor já transferido pela Suelyn a Lucas para pagamento com boleto atualizado e envio do comprovante. Assistência 24h Plano Essencial Gratuito Apartamento: mão de obra pela Porto; peças por quem contrata.'
    where numero_apolice = '114 76 04153485';
  else
    insert into public.seguros (
      contrato_id, imovel_id, seguradora, numero_apolice, tipo, cobertura,
      premio, inicio_vigencia, fim_vigencia, data_renovacao, observacao
    ) values (
      v_locacao_id, v_imovel_id, 'Porto Seguro', '114 76 04153485', 'residencial',
      'Porto Residência Habitual — proposta 11 87517216',
      259.08, date '2026-12-09', date '2027-12-09', date '2027-12-09',
      'Segurada: Suelyn Damaceno da Silva. Vigência das 24h de 09/12/2026 às 24h de 09/12/2027. Boleto único de R$ 259,08 com vencimento em 20/12/2026; valor já transferido pela Suelyn a Lucas para pagamento com boleto atualizado e envio do comprovante. Assistência 24h Plano Essencial Gratuito Apartamento: mão de obra pela Porto; peças por quem contrata.'
    );
  end if;
end $$;

-- Conferência rápida (não altera nada):
select i.titulo, c.tipo, c.status, c.inquilino_nome, c.locador_nome,
       c.inicio, c.fim, c.dia_vencimento, c.aluguel, c.lembretes_ativos
from public.contratos c
join public.imoveis i on i.id = c.imovel_id
where i.matricula = '142880'
order by c.tipo;
