-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0015: laudos de vistoria (entrada e saída em campos separados),
-- contestação registrada e classificação completa de manutenção.
--
-- Rodar no SQL Editor do Supabase ANTES de publicar o código novo.
-- Pode rodar mais de uma vez sem erro.
-- Nenhum envio é ativado: não mexe em config_lembretes, não cria cobrança,
-- convite ou notificação para inquilina/proprietário.

-- ---------------------------------------------------------- anexos
-- Tipos próprios para não misturar laudo/termo/contestação com contrato.
alter table public.anexos_contrato
  drop constraint if exists anexos_contrato_tipo_documento_check;
alter table public.anexos_contrato
  add constraint anexos_contrato_tipo_documento_check
  check (tipo_documento in (
    'locacao', 'administracao', 'intermediacao', 'termo',
    'laudo_entrada', 'laudo_saida', 'contestacao', 'outro'
  ));

-- ---------------------------------------------------------- laudos
-- Um registro por contrato e tipo: entrada e saída nunca se misturam.
-- A saída nasce vazia/futura (status pendente) para anexar depois.
create table if not exists public.laudos_vistoria (
  id bigint generated always as identity primary key,
  contrato_id bigint not null references public.contratos(id) on delete cascade,
  imovel_id bigint references public.imoveis(id) on delete set null,
  tipo text not null check (tipo in ('entrada', 'saida')),
  numero text,
  data_vistoria date,
  data_assinatura date,
  status text not null default 'pendente'
    check (status in ('pendente', 'aguardando_assinatura', 'assinado', 'contestado', 'concluido')),
  prazo_contestacao date,
  contestacao_recebida_em date,
  contestacao_status text not null default 'nao_recebida'
    check (contestacao_status in ('nao_recebida', 'recebida', 'em_analise', 'respondida', 'encerrada')),
  itens_contestados text,
  observacao text,
  anexo_id bigint references public.anexos_contrato(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contrato_id, tipo)
);

create index if not exists laudos_vistoria_imovel_idx
  on public.laudos_vistoria (imovel_id);
create index if not exists laudos_vistoria_prazo_idx
  on public.laudos_vistoria (prazo_contestacao);

alter table public.laudos_vistoria enable row level security;

-- Só a administração vê/edita laudos e contestação, como os anexos.
drop policy if exists "laudos admin" on public.laudos_vistoria;
create policy "laudos admin" on public.laudos_vistoria
  for all using (public.sou_admin()) with check (public.sou_admin());

grant select, insert, update, delete on public.laudos_vistoria to authenticated;

-- ---------------------------------------------------------- manutenção
-- Classificação completa do chamado: de onde veio, quem decide/executa
-- (encaminhamento) e quando foi registrado. A administração só
-- recepciona, classifica e encaminha — não executa nem compra peças.
alter table public.chamados
  add column if not exists origem text not null default 'demanda';
alter table public.chamados
  add column if not exists responsavel_encaminhamento text;
alter table public.chamados
  add column if not exists item_numero int;
alter table public.chamados
  add column if not exists data_registro date;
alter table public.chamados
  add column if not exists laudo_id bigint references public.laudos_vistoria(id) on delete set null;

-- Registro feito pela própria administração (ex.: lista de contestação
-- lançada no sistema) não gera notificação interna nova: quem registrou
-- já sabe. Chamado aberto pela inquilina continua notificando.
create or replace function public.criar_notificacao_novo_chamado()
returns trigger
language plpgsql
as $$
declare
  v_imovel text;
  v_inquilino text;
  v_config_ativo boolean;
  v_tipo_rotulo text;
begin
  if public.meu_papel() = 'admin' then
    return new;
  end if;
  if coalesce(new.origem, '') in ('registro_administracao', 'contestacao_laudo', 'proprietario') then
    return new;
  end if;

  select ativo into v_config_ativo
  from public.config_notificacoes
  where tipo = 'novo_chamado';
  if v_config_ativo is false then
    return new;
  end if;

  select i.titulo, c.inquilino_nome into v_imovel, v_inquilino
  from public.contratos c
  left join public.imoveis i on i.id = c.imovel_id
  where c.id = new.contrato_id;

  v_tipo_rotulo := case new.tipo
    when 'manutencao' then 'manutenção'
    when 'financeiro' then 'financeiro'
    when 'contrato' then 'de contrato'
    when 'documentos' then 'de documentos'
    when 'vistoria' then 'de vistoria'
    when 'vizinhanca' then 'de vizinhança'
    else new.tipo
  end;

  insert into public.notificacoes (tipo, titulo, mensagem, contrato_id, chamado_id)
  values (
    'novo_chamado',
    'Novo chamado — ' || coalesce(v_imovel, 'Imóvel'),
    'Protocolo ' || new.protocolo || ' — ' || coalesce(v_inquilino, 'inquilino(a)') ||
    ' abriu um chamado ' || v_tipo_rotulo ||
    ' no imóvel ' || coalesce(v_imovel, '—') || ': "' || new.titulo || '".',
    new.contrato_id,
    new.id
  );
  return new;
exception when others then
  return new;
end;
$$;

-- Esta migration não altera config_lembretes nem liga qualquer envio.

-- ---------------------------------------------------------- contas
-- Conta visível/editável com divisão entre as partes e observação.
-- Status 'nao_receber' para conta marcada NÃO RECEBER (ex.: energia
-- zerada que vai para conta futura), sem virar cobrança.
alter table public.contas_consumo
  add column if not exists observacao text;
alter table public.contas_consumo
  add column if not exists parte_inquilina numeric;
alter table public.contas_consumo
  add column if not exists parte_proprietario numeric;
alter table public.contas_consumo
  drop constraint if exists contas_consumo_status_check;
alter table public.contas_consumo
  add constraint contas_consumo_status_check
  check (status in ('pendente', 'rateada', 'paga', 'atrasada', 'nao_receber'));
