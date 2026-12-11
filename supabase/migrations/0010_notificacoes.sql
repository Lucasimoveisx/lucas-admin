-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0010: central de notificações da administração.
--
-- Rodar no SQL Editor do Supabase (New query > Run). Pode rodar mais
-- de uma vez sem erro. O app funciona mesmo antes dela, mas sem a aba
-- de Notificações: a página avisa que as notificações ainda não foram
-- criadas no banco.
--
-- Para que serve: avisar a administração (Lucas e Alice) quando chega
-- um novo chamado — hoje ele só descobre abrindo a aba de Chamados.
-- Um trigger em `chamados` cria a notificação sozinho, então cobre
-- todos os jeitos de abrir chamado (área da inquilina e admin) sem
-- mudar nenhuma tela. Só a administração vê as notificações: locador,
-- inquilino e Portal anônimo nunca tocam nelas.
-- A tabela `config_notificacoes` tem um interruptor por tipo: se o
-- tipo estiver desligado, o trigger não cria a notificação.

-- ---------------------------------------------------------------- notificações
-- `tipo` é texto livre de propósito: novos tipos no futuro (ex.:
-- cobrança vencida, contrato vencendo) entram sem mudar a tabela.
create table if not exists public.notificacoes (
  id bigint generated always as identity primary key,
  tipo text not null default 'novo_chamado',
  titulo text not null,
  mensagem text not null,
  contrato_id bigint references public.contratos(id) on delete set null,
  chamado_id bigint references public.chamados(id) on delete set null,
  lida boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.notificacoes enable row level security;

drop policy if exists "notificacoes admin" on public.notificacoes;
create policy "notificacoes admin" on public.notificacoes
  for all using (public.sou_admin()) with check (public.sou_admin());

-- O cliente (anon key) precisa poder ler/escrever a tabela; o RLS acima
-- é quem decide quem pode o quê.
grant select, insert, update, delete on public.notificacoes to authenticated;

-- ---------------------------------------------------------------- configuração
-- Um interruptor por tipo de notificação. Linha ausente = ligado.
create table if not exists public.config_notificacoes (
  tipo text primary key,
  ativo boolean not null default true,
  descricao text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.config_notificacoes enable row level security;

drop policy if exists "config notificacoes admin" on public.config_notificacoes;
create policy "config notificacoes admin" on public.config_notificacoes
  for all using (public.sou_admin()) with check (public.sou_admin());

grant select, insert, update, delete on public.config_notificacoes to authenticated;

insert into public.config_notificacoes (tipo, ativo, descricao)
values ('novo_chamado', true, 'Novo chamado de manutenção')
on conflict (tipo) do nothing;

-- ---------------------------------------------------------------- trigger
-- Avisa a administração a cada novo chamado, EXCETO quando quem abriu
-- foi a própria administração (ela já sabe). `auth.uid()` e
-- `public.meu_papel()` vêm do JWT da sessão que fez o insert: na área
-- da inquilina o papel é 'inquilino' (cria a notificação); no admin é
-- 'admin' (não cria); sem sessão (service_role/anon) o papel é nulo e
-- a notificação é criada — melhor avisar do que perder um chamado.
-- A função roda como postgres (dono da função), então lê profiles e
-- config_notificacoes mesmo com o RLS ligado.
-- O bloco EXCEPTION garante que a notificação nunca trave a abertura
-- do chamado: se qualquer coisa falhar aqui, o chamado segue normal.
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

drop trigger if exists trg_chamados_nova_notificacao on public.chamados;
create trigger trg_chamados_nova_notificacao
  after insert on public.chamados
  for each row execute function public.criar_notificacao_novo_chamado();
