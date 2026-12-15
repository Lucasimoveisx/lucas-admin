-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0014: cadastro em lote, Clientes (derivado), exclusão total
-- controlada e calendário editável de IPTU/condomínio.
--
-- Rodar no SQL Editor do Supabase ANTES de publicar o código novo.
-- Pode rodar mais de uma vez sem erro.
--
-- Decisões de segurança:
-- - Nenhum envio é ativado por esta migration.
-- - A exclusão continua restrita pelas políticas RLS existentes
--   (admin gerencia; locador/inquilino só leem o que é deles).
-- - Anexos, apólices, convites, tarefas e contatos NÃO são apagados em
--   cascata ao excluir contrato/imóvel: eles apenas perdem o vínculo
--   (on delete set null já existente), para Lucas decidir depois.
-- - Registros operacionais do contrato (cobranças, demonstrativos,
--   chamados, consumo e documentos financeiros) acompanham a exclusão
--   do contrato, após a confirmação forte na tela.

-- ---------------------------------------------------------- calendário
-- IPTU editável por imóvel. O padrão preserva o comportamento anterior
-- (todos os meses); no Ap 307, Lucas configura fev–nov na tela.
alter table public.imoveis
  add column if not exists iptu_meses int[] not null
  default array[1,2,3,4,5,6,7,8,9,10,11,12];

-- Dia de vencimento do boleto do condomínio perante o condomínio.
-- Não altera o dia em que a inquilina reembolsa junto do aluguel.
alter table public.imoveis
  add column if not exists condominio_dia_vencimento int not null default 10;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'imoveis_iptu_meses_check'
      and conrelid = 'public.imoveis'::regclass
  ) then
    alter table public.imoveis
      add constraint imoveis_iptu_meses_check
      check (iptu_meses <@ array[1,2,3,4,5,6,7,8,9,10,11,12]);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'imoveis_condominio_dia_vencimento_check'
      and conrelid = 'public.imoveis'::regclass
  ) then
    alter table public.imoveis
      add constraint imoveis_condominio_dia_vencimento_check
      check (condominio_dia_vencimento between 1 and 28);
  end if;
end $$;

-- ---------------------------------------------------------- exclusão total
-- Troca somente as chaves que hoje bloqueiam a exclusão. A função abaixo
-- localiza a FK pelo nome real no banco, sem depender do nome gerado.
create or replace function public.trocar_fk_para_cascade(
  p_tabela text,
  p_coluna text,
  p_tabela_referenciada text
) returns void
language plpgsql
as $$
declare
  v_constraint text;
begin
  select c.conname
    into v_constraint
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  join pg_class rt on rt.oid = c.confrelid
  join pg_attribute a on a.attrelid = t.oid and a.attnum = any(c.conkey)
  where c.contype = 'f'
    and n.nspname = 'public'
    and t.relname = p_tabela
    and rt.relname = p_tabela_referenciada
    and a.attname = p_coluna
  limit 1;

  if v_constraint is not null then
    execute format('alter table public.%I drop constraint %I', p_tabela, v_constraint);
  end if;

  execute format(
    'alter table public.%I add constraint %I foreign key (%I) references public.%I(id) on delete cascade',
    p_tabela,
    p_tabela || '_' || p_coluna || '_fkey',
    p_coluna,
    p_tabela_referenciada
  );
exception
  when duplicate_object then
    null;
end;
$$;

select public.trocar_fk_para_cascade('contratos', 'imovel_id', 'imoveis');
select public.trocar_fk_para_cascade('cobrancas', 'contrato_id', 'contratos');
select public.trocar_fk_para_cascade('repasses', 'contrato_id', 'contratos');
select public.trocar_fk_para_cascade('chamados', 'contrato_id', 'contratos');
select public.trocar_fk_para_cascade('contas_consumo', 'contrato_id', 'contratos');

-- Documentos financeiros nasceram na migration 0009; só troca se existir.
do $$
begin
  if to_regclass('public.documentos_financeiros') is not null then
    perform public.trocar_fk_para_cascade(
      'documentos_financeiros', 'contrato_id', 'contratos'
    );
  end if;
end $$;

drop function if exists public.trocar_fk_para_cascade(text, text, text);

-- Grants explícitos para o cliente autenticado. Quem pode excluir continua
-- sendo decidido pelo RLS (políticas "admin" das migrations anteriores).
grant select, insert, update, delete on public.imoveis to authenticated;
grant select, insert, update, delete on public.contratos to authenticated;
grant select, insert, update, delete on public.cobrancas to authenticated;
grant select, insert, update, delete on public.boletos to authenticated;
grant select, insert, update, delete on public.repasses to authenticated;
grant select, insert, update, delete on public.chamados to authenticated;
grant select, insert, update, delete on public.chamado_mensagens to authenticated;
grant select, insert, update, delete on public.contas_consumo to authenticated;
grant select, insert, update, delete on public.envios_lembrete to authenticated;

-- Esta migration não altera config_lembretes nem liga qualquer envio.
