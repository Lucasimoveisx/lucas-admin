-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0007: agenda — tarefas manuais, estado dos eventos
-- automáticos (feito / ignorado / adiado) e interruptores de categoria.
--
-- Rodar no SQL Editor do Supabase (New query > Run). Pode rodar mais
-- de uma vez sem erro. O app funciona mesmo antes dela: sem as tabelas,
-- a aba Agenda mostra só os eventos automáticos e avisa que falta rodar
-- a migration (sem os botões de concluir/ignorar/adiar e sem as tarefas
-- manuais).

-- ---------------------------------------------------------------- tarefas
-- Tarefas manuais criadas pelo Lucas na agenda: título, instrução,
-- data, categoria e vínculo opcional com imóvel, contrato, cobrança
-- ou chamado. Só admin vê e mexe (mesmo padrão das outras tabelas).
create table if not exists public.tarefas_agenda (
  id bigint generated always as identity primary key,
  titulo text not null,
  descricao text,
  data date not null,
  categoria text not null default 'tarefa' check (categoria in ('cobranca','demonstrativo','chaves','laudo','contrato','chamado','lembrete','tarefa')),
  imovel_id bigint references public.imoveis(id) on delete set null,
  contrato_id bigint references public.contratos(id) on delete set null,
  cobranca_id bigint references public.cobrancas(id) on delete set null,
  chamado_id bigint references public.chamados(id) on delete set null,
  concluida boolean not null default false,
  criada_por uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tarefas_agenda enable row level security;

drop policy if exists "tarefas agenda admin" on public.tarefas_agenda;
create policy "tarefas agenda admin" on public.tarefas_agenda
  for all using (public.sou_admin()) with check (public.sou_admin());

-- O cliente (anon key) precisa poder ler/escrever a tabela; o RLS acima
-- é quem decide quem pode o quê.
grant select, insert, update, delete on public.tarefas_agenda to authenticated;

-- ------------------------------------------------- estado dos automáticos
-- A regra continua existindo; o que muda é só a exibição: "feito" e
-- "ignorado" tiram o evento das listas de pendentes; "adiado" move o
-- evento para outra data. A chave é o id estável do evento (ex.:
-- cob-12-enviar, ciclo-3-2027-01-gerar, chamado-7).
create table if not exists public.agenda_conclusoes (
  chave text primary key,
  estado text not null check (estado in ('feito','ignorado','adiado')),
  adiado_para date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.agenda_conclusoes enable row level security;

drop policy if exists "agenda conclusoes admin" on public.agenda_conclusoes;
create policy "agenda conclusoes admin" on public.agenda_conclusoes
  for all using (public.sou_admin()) with check (public.sou_admin());

grant select, insert, update, delete on public.agenda_conclusoes to authenticated;

-- --------------------------------------------------- interruptores (liga/desliga)
-- Uma única linha: quais categorias de eventos automáticos o Lucas
-- desligou na agenda. Sem linha, tudo aparece.
create table if not exists public.agenda_config (
  id bigint generated always as identity primary key,
  categorias_desligadas text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.agenda_config enable row level security;

drop policy if exists "agenda config admin" on public.agenda_config;
create policy "agenda config admin" on public.agenda_config
  for all using (public.sou_admin()) with check (public.sou_admin());

grant select, insert, update, delete on public.agenda_config to authenticated;

-- ------------------------------------------------- canal do envio (WhatsApp)
-- O lembrete pode sair por e-mail (rotina automática) ou por WhatsApp
-- (mensagem pronta que o Lucas copia e envia). A coluna tem default
-- 'email', então os inserts da rotina de e-mail — que não passam o
-- canal — continuam funcionando sem mudar nada. A rotina confere
-- envios_lembrete por cobranca_id + momento + status 'enviado' SEM
-- filtrar por canal: um envio por WhatsApp também evita um e-mail
-- duplicado no mesmo momento (e vice-versa).
alter table public.envios_lembrete
  add column if not exists canal text not null default 'email'
  check (canal in ('email', 'whatsapp'));
