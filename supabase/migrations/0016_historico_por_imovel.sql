-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0016: histórico por imóvel reaproveitando a auditoria.
-- Data e descrição editáveis pela administração; ações relevantes são
-- registradas automaticamente por triggers. Idempotente.
-- Nenhum envio é ativado: não mexe em lembretes, cobrança, convite ou
-- notificação. Histórico é interno da administração.

alter table public.auditoria add column if not exists imovel_id bigint;
alter table public.auditoria add column if not exists contrato_id bigint;
alter table public.auditoria add column if not exists data_evento date;
alter table public.auditoria add column if not exists titulo text;
alter table public.auditoria add column if not exists origem text not null default 'automatico';
alter table public.auditoria add column if not exists chave_unica text;

update public.auditoria
set data_evento = created_at::date
where data_evento is null;

alter table public.auditoria alter column data_evento set default current_date;
alter table public.auditoria alter column data_evento set not null;

create unique index if not exists auditoria_chave_unica_idx
  on public.auditoria (chave_unica) where chave_unica is not null;
create index if not exists auditoria_imovel_data_idx
  on public.auditoria (imovel_id, data_evento desc, id desc);
create index if not exists auditoria_contrato_data_idx
  on public.auditoria (contrato_id, data_evento desc, id desc);

-- Vincula registros antigos quando a entidade permite identificar.
update public.auditoria a set imovel_id = a.entidade_id
where a.imovel_id is null and a.entidade = 'imoveis' and a.entidade_id is not null;

update public.auditoria a
set contrato_id = c.id, imovel_id = coalesce(a.imovel_id, c.imovel_id)
from public.contratos c
where a.entidade = 'contratos' and a.entidade_id = c.id
  and (a.contrato_id is null or a.imovel_id is null);

-- Administração pode corrigir data/título/descrição e excluir lançamento.
drop policy if exists "auditoria admin gerencia" on public.auditoria;
create policy "auditoria admin gerencia" on public.auditoria
  for all using (public.sou_admin()) with check (public.sou_admin());
grant select, insert, update, delete on public.auditoria to authenticated;

-- Registro automático. imovel_id/contrato_id não têm FK de propósito:
-- o histórico continua existindo mesmo se contrato/imóvel for excluído.
create or replace function public.registrar_historico_imovel()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_old jsonb;
  v_id bigint;
  v_imovel_id bigint;
  v_contrato_id bigint;
  v_titulo text;
  v_detalhe text;
  v_acao text;
  v_usuario uuid;
  v_usuario_nome text;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_old := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  v_id := nullif(v_row->>'id', '')::bigint;
  v_acao := case tg_op when 'INSERT' then 'criar' when 'UPDATE' then 'editar' else 'excluir' end;

  if tg_table_name = 'imoveis' then
    v_imovel_id := v_id;
    v_titulo := case tg_op when 'INSERT' then 'Imóvel cadastrado' when 'UPDATE' then 'Imóvel atualizado' else 'Imóvel excluído' end;
    v_detalhe := coalesce(v_row->>'titulo', 'Imóvel');
  elsif tg_table_name = 'contratos' then
    v_contrato_id := v_id;
    v_imovel_id := nullif(v_row->>'imovel_id', '')::bigint;
    v_titulo := case tg_op when 'INSERT' then 'Contrato cadastrado' when 'UPDATE' then 'Contrato atualizado' else 'Contrato excluído' end;
    v_detalhe := concat_ws(' — ', initcap(coalesce(v_row->>'tipo','contrato')), v_row->>'inquilino_nome', v_row->>'locador_nome', v_row->>'status');
  else
    v_contrato_id := nullif(v_row->>'contrato_id', '')::bigint;
    v_imovel_id := nullif(v_row->>'imovel_id', '')::bigint;
    if v_imovel_id is null and v_contrato_id is not null then
      select imovel_id into v_imovel_id from public.contratos where id = v_contrato_id;
    end if;

    v_titulo := case tg_table_name
      when 'anexos_contrato' then case tg_op when 'INSERT' then 'Documento anexado' when 'UPDATE' then 'Documento atualizado' else 'Documento excluído' end
      when 'laudos_vistoria' then case when v_row->>'contestacao_status' = 'recebida' and coalesce(v_old->>'contestacao_status','') <> 'recebida'
        then 'Contestação do laudo registrada'
        else 'Laudo de vistoria ' || coalesce(v_row->>'tipo','') || case tg_op when 'INSERT' then ' registrado' when 'UPDATE' then ' atualizado' else ' excluído' end end
      when 'chamados' then case tg_op when 'INSERT' then 'Manutenção/chamado registrado' when 'UPDATE' then 'Manutenção/chamado atualizado' else 'Manutenção/chamado excluído' end
      when 'contas_consumo' then case tg_op when 'INSERT' then 'Conta de consumo registrada' when 'UPDATE' then 'Conta de consumo atualizada' else 'Conta de consumo excluída' end
      when 'documentos_financeiros' then case tg_op when 'INSERT' then 'Conta/documento registrado' when 'UPDATE' then 'Conta/documento atualizado' else 'Conta/documento excluído' end
      when 'seguros' then case tg_op when 'INSERT' then 'Seguro registrado' when 'UPDATE' then 'Seguro atualizado' else 'Seguro excluído' end
      when 'cobrancas' then case tg_op when 'INSERT' then 'Cobrança registrada' when 'UPDATE' then 'Cobrança atualizada' else 'Cobrança excluída' end
      else 'Ação registrada'
    end;

    v_detalhe := concat_ws(' — ',
      nullif(v_row->>'titulo',''),
      nullif(v_row->>'nome_arquivo',''),
      nullif(v_row->>'protocolo',''),
      nullif(v_row->>'descricao',''),
      case when tg_table_name = 'seguros' then concat_ws(' ', v_row->>'seguradora', 'apólice', v_row->>'numero_apolice') end,
      case when tg_table_name = 'laudos_vistoria' then concat_ws(' ', 'nº', v_row->>'numero', v_row->>'status') end,
      case when tg_table_name in ('contas_consumo','cobrancas','documentos_financeiros')
        then concat_ws(' ', coalesce(v_row->>'tipo',''), coalesce(v_row->>'competencia',''), coalesce(v_row->>'status','')) end
    );
  end if;

  if v_imovel_id is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  v_usuario := auth.uid();
  if v_usuario is not null then
    select nome into v_usuario_nome from public.profiles where id = v_usuario;
  end if;

  insert into public.auditoria (
    usuario_id, usuario_nome, acao, entidade, entidade_id, detalhe,
    imovel_id, contrato_id, data_evento, titulo, origem
  ) values (
    v_usuario, v_usuario_nome, v_acao, tg_table_name, v_id,
    nullif(left(v_detalhe, 1000), ''), v_imovel_id, v_contrato_id,
    current_date, v_titulo, 'automatico'
  );
  return case when tg_op = 'DELETE' then old else new end;
exception when others then
  -- Histórico nunca pode impedir a ação principal.
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Cria triggers só nas tabelas existentes (seguro em instalações parciais).
do $$
declare
  t text;
begin
  foreach t in array array[
    'imoveis','contratos','anexos_contrato','laudos_vistoria','chamados',
    'contas_consumo','documentos_financeiros','seguros','cobrancas'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists historico_imovel_%I on public.%I', t, t);
      execute format(
        'create trigger historico_imovel_%I after insert or update or delete on public.%I for each row execute function public.registrar_historico_imovel()',
        t, t
      );
    end if;
  end loop;
end $$;
