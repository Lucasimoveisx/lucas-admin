-- Lucas Imóveis X — Portal do Inquilino anônimo (0004)
-- Rodar no SQL Editor do Supabase depois da 0001 (ou `supabase db push`).
-- Idempotente: pode rodar mais de uma vez sem erro.
--
-- Problema: o Portal entra só com o código do contrato, sem login — mas
-- as policies da 0001 só permitem SELECT em contratos/cobrancas/boletos/
-- chamados para admin, locador_id = auth.uid() ou inquilino_id =
-- auth.uid(). Sem login, auth.uid() é nulo e o Portal sempre respondia
-- "Código inválido".
--
-- Solução (mesmo padrão dos convites na 0002): uma função SECURITY
-- DEFINER que valida o código e devolve SOMENTE os dados daquele
-- contrato — dados básicos do contrato e do imóvel, cobranças, boletos/
-- Pix ativos e chamados. A função nunca lista contratos e nunca devolve
-- dados de outro contrato. Nenhuma policy foi alterada e a role anon
-- continua sem nenhum acesso direto às tabelas: só EXECUTE na função.
--
-- O que a função NÃO devolve (de propósito): nome do proprietário,
-- taxa de administração, repasses, caução, e-mail/contato do inquilino,
-- documento do pagador e linha digitável — o Portal só mostra o que o
-- inquilino precisa para pagar e acompanhar: cobranças, Pix e chamados.
--
-- Limitação conhecida: o código do portal tem 6 caracteres e o bloqueio
-- após 5 tentativas erradas é local ao navegador (veja
-- src/lib/bloqueio.ts). Ou seja: trocar de navegador ou limpar os dados
-- zera o contador. Não trate o código como senha forte — ele é um
-- atalho prático, e o Portal só mostra cobranças e chamados daquele
-- contrato (sem proprietário, sem taxa, sem repasses). Para proteção
-- de verdade, o bloqueio precisa ir para uma Edge Function (veja o
-- README, "O que ainda falta").

create or replace function public.consultar_portal(p_codigo text)
returns jsonb
language sql stable security definer
set search_path = public as $$
  select jsonb_build_object(
    'contrato', jsonb_build_object(
      'id', c.id,
      'inquilino_nome', c.inquilino_nome,
      'inicio', c.inicio,
      'fim', c.fim,
      'dia_vencimento', c.dia_vencimento,
      'aluguel', c.aluguel,
      'status', c.status,
      'imovel_titulo', i.titulo,
      'imovel_endereco', i.endereco,
      'imovel_tipo', i.tipo
    ),
    'cobrancas', coalesce((
      select jsonb_agg(t) from (
        select cb.id, cb.competencia, cb.tipo, cb.descricao, cb.valor,
               cb.vencimento, cb.status, cb.pago_em, cb.forma_pagamento
        from public.cobrancas cb
        where cb.contrato_id = c.id
        order by cb.vencimento, cb.id
      ) t
    ), '[]'::jsonb),
    'boletos', coalesce((
      select jsonb_agg(t) from (
        select b.id, b.cobranca_id, b.beneficiario, b.valor, b.vencimento,
               b.chave_pix, b.tipo_chave_pix, b.cidade, b.pix_copia_cola, b.status
        from public.boletos b
        join public.cobrancas cb on cb.id = b.cobranca_id
        where cb.contrato_id = c.id and b.status = 'ativo'
        order by b.vencimento, b.id
      ) t
    ), '[]'::jsonb),
    'chamados', coalesce((
      select jsonb_agg(t) from (
        select ch.id, ch.protocolo, ch.tipo, ch.titulo, ch.prioridade,
               ch.status, ch.responsavel_lei, ch.created_at
        from public.chamados ch
        where ch.contrato_id = c.id
        order by ch.created_at desc, ch.id desc
      ) t
    ), '[]'::jsonb)
  )
  from public.contratos c
  join public.imoveis i on i.id = c.imovel_id
  where c.codigo_portal = upper(trim(p_codigo));
$$;
revoke all on function public.consultar_portal(text) from public;
grant execute on function public.consultar_portal(text) to anon, authenticated;
