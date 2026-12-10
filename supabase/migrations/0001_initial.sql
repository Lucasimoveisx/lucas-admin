-- Lucas Imóveis X — Administração de Locações (standalone)
-- Banco vazio por padrão: nenhuma seed de imóvel, contrato, pessoa ou chave Pix.
-- Rodar no SQL Editor do Supabase (ou `supabase db push`).
-- Auth: Supabase Auth (e-mail + senha). Telefone é usado como identificador
-- de login no app e fica salvo no perfil; a senha fica só no Auth, nunca aqui.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- perfis
-- Um perfil por usuário do Auth. papel: admin | locador | inquilino
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  telefone text,
  email text not null,
  papel text not null check (papel in ('admin','locador','inquilino')),
  responsavel boolean not null default false, -- só Lucas é responsável
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- imóveis
create table if not exists public.imoveis (
  id bigint generated always as identity primary key,
  proprietario_id uuid references public.profiles(id),
  proprietario_nome text not null,
  titulo text not null,
  tipo text not null default 'apartamento', -- apartamento|casa|sobrado|comercial|galpao|terreno
  endereco text not null,
  bairro text,
  cidade text not null default 'Jundiaí',
  uf text not null default 'SP',
  cep text,
  area_privativa numeric,
  aluguel numeric not null default 0,
  condominio numeric not null default 0,
  iptu_mensal numeric not null default 0,
  iptu_parcela_a_confirmar boolean not null default true,
  matricula text,
  status text not null default 'vago' check (status in ('vago','alugado','manutencao')),
  observacao text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- contratos
create table if not exists public.contratos (
  id bigint generated always as identity primary key,
  imovel_id bigint not null references public.imoveis(id) on delete restrict,
  locador_id uuid references public.profiles(id),
  inquilino_id uuid references public.profiles(id),
  inquilino_nome text not null,
  inquilino_email text,
  inquilino_contato text,
  locador_nome text not null,
  inicio date not null,
  fim date not null,
  dia_vencimento int not null default 12 check (dia_vencimento between 1 and 28),
  aluguel numeric not null,
  indice text not null default 'ipca',
  garantia text not null default 'caucao',
  caucao_valor numeric not null default 0,
  taxa_admin_pct numeric not null default 10,
  taxa_a_partir_do_aluguel int not null default 2, -- taxa só a partir do 2º aluguel recebido
  alugueis_recebidos int not null default 0,
  codigo_portal text unique, -- gerado automaticamente no cadastro (6 caracteres)
  lembretes_ativos boolean not null default false,
  status text not null default 'ativo' check (status in ('ativo','encerrado')),
  observacao text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- cobranças
create table if not exists public.cobrancas (
  id bigint generated always as identity primary key,
  contrato_id bigint not null references public.contratos(id) on delete restrict,
  competencia text not null, -- YYYY-MM
  tipo text not null default 'aluguel', -- aluguel|condominio|iptu|consumo|outros
  descricao text not null,
  valor numeric not null check (valor >= 0),
  vencimento date not null,
  status text not null default 'pendente' check (status in ('pendente','pago','cancelado','atrasado')),
  pago_em date,
  forma_pagamento text,
  created_at timestamptz not null default now(),
  unique (contrato_id, competencia, tipo)
);

-- ---------------------------------------------------------------- contas de recebimento (do proprietário)
create table if not exists public.contas_recebimento (
  id bigint generated always as identity primary key,
  proprietario_id uuid references public.profiles(id),
  proprietario_nome text not null,
  rotulo text not null,
  banco text not null,
  agencia text not null,
  conta text not null,
  tipo_conta text not null default 'corrente' check (tipo_conta in ('corrente','poupanca','pagamento')),
  titular_nome text not null,
  titular_doc text not null,
  chave_pix text not null,
  tipo_chave_pix text not null check (tipo_chave_pix in ('cpf','cnpj','email','telefone','aleatoria')),
  cidade text not null,
  padrao boolean not null default false,
  observacao text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- boletos / Pix
create table if not exists public.boletos (
  id bigint generated always as identity primary key,
  cobranca_id bigint references public.cobrancas(id) on delete set null,
  conta_id bigint references public.contas_recebimento(id) on delete set null,
  beneficiario text not null,
  pagador_nome text not null,
  pagador_doc text,
  descricao text,
  valor numeric not null check (valor >= 0),
  vencimento date not null,
  chave_pix text,
  tipo_chave_pix text check (tipo_chave_pix in ('cpf','cnpj','email','telefone','aleatoria')),
  cidade text,
  pix_copia_cola text,
  -- boleto bancário é SIMULADO: sem convênio não compensa em banco
  linha_digitavel_simulada text,
  status text not null default 'ativo' check (status in ('ativo','pago','cancelado')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- repasses
create table if not exists public.repasses (
  id bigint generated always as identity primary key,
  contrato_id bigint references public.contratos(id) on delete restrict,
  competencia text not null,
  bruto numeric not null,
  taxa_pct numeric not null default 10,
  taxa_valor numeric not null default 0, -- zero enquanto não atingir taxa_a_partir_do_aluguel
  liquido numeric not null,
  pago_em date,
  observacao text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- chamados
create table if not exists public.chamados (
  id bigint generated always as identity primary key,
  contrato_id bigint references public.contratos(id) on delete restrict,
  protocolo text not null unique,
  tipo text not null default 'manutencao', -- manutencao|financeiro|contrato|documentos|vistoria|vizinhanca
  titulo text not null,
  descricao text not null,
  prioridade text not null default 'media' check (prioridade in ('baixa','media','alta','urgente')),
  status text not null default 'aberto' check (status in ('aberto','em_analise','direcionado','aguardando_retorno','resolvido','fechado')),
  responsavel_lei text, -- arts. 22/23 Lei do Inquilinato: locador|locatario
  canal text,
  created_at timestamptz not null default now()
);
create table if not exists public.chamado_mensagens (
  id bigint generated always as identity primary key,
  chamado_id bigint not null references public.chamados(id) on delete cascade,
  autor_id uuid references public.profiles(id),
  autor_nome text not null,
  mensagem text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- contas de consumo
create table if not exists public.contas_consumo (
  id bigint generated always as identity primary key,
  contrato_id bigint not null references public.contratos(id) on delete restrict,
  tipo text not null, -- luz|agua|gas|internet|telefone|outros
  concessionaria text,
  instalacao_medidor text,
  leitura_anterior numeric,
  leitura_atual numeric,
  data_leitura_anterior date,
  data_leitura_atual date,
  consumo numeric generated always as (leitura_atual - leitura_anterior) stored,
  valor_total numeric,
  tarifa_media numeric generated always as (
    case when leitura_atual is not null and leitura_anterior is not null
      and (leitura_atual - leitura_anterior) > 0 and valor_total is not null
      then valor_total / (leitura_atual - leitura_anterior) else null end
  ) stored,
  periodo_inicio date,
  periodo_fim date,
  competencia text,
  vencimento date,
  status text not null default 'pendente' check (status in ('pendente','rateada','paga','atrasada')),
  metodo_rateio text, -- prorata_dias|leitura|rateio
  calculo_registrado text, -- conta explicada, ex.: "30 dias x R$ 10,00 = R$ 300,00"
  cobranca_id bigint references public.cobrancas(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- lembretes / config
create table if not exists public.config_lembretes (
  id bigint generated always as identity primary key,
  geral_ativo boolean not null default false, -- começa DESLIGADO
  dias_antes int not null default 5,
  enviar_no_dia boolean not null default true,
  dias_depois int not null default 1,
  assunto text not null default 'Lembrete de pagamento — aluguel',
  corpo text not null default 'Olá {{inquilino}}, o aluguel de {{imovel}} no valor de R$ {{valor}} vence em {{vencimento}}. Pix copia e cola: {{pix}}',
  assinatura text not null default 'Lucas Imóveis X — Administração de Locações',
  updated_at timestamptz not null default now()
);
create table if not exists public.envios_lembrete (
  id bigint generated always as identity primary key,
  cobranca_id bigint references public.cobrancas(id) on delete set null,
  contrato_id bigint references public.contratos(id) on delete set null,
  destinatario text not null,
  momento text not null, -- antes|dia|depois|manual|teste
  status text not null default 'pendente' check (status in ('pendente','enviado','erro','ignorado')),
  erro text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- auditoria
create table if not exists public.auditoria (
  id bigint generated always as identity primary key,
  usuario_id uuid references public.profiles(id),
  usuario_nome text,
  acao text not null, -- login|logout|criar|editar|excluir|exportar_backup|restaurar_backup|gerar_cobranca|gerar_pix|enviar_lembrete
  entidade text,
  entidade_id bigint,
  detalhe text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- tentativas de acesso (bloqueio 5 erros / 15 min)
create table if not exists public.tentativas_acesso (
  id bigint generated always as identity primary key,
  identificador text not null, -- telefone ou e-mail (login) ou código do portal
  canal text not null default 'login', -- login|portal
  tentativas int not null default 0,
  bloqueado_ate timestamptz,
  updated_at timestamptz not null default now(),
  unique (identificador, canal)
);

-- ================================================================ RLS
alter table public.profiles enable row level security;
alter table public.imoveis enable row level security;
alter table public.contratos enable row level security;
alter table public.cobrancas enable row level security;
alter table public.boletos enable row level security;
alter table public.contas_recebimento enable row level security;
alter table public.repasses enable row level security;
alter table public.chamados enable row level security;
alter table public.chamado_mensagens enable row level security;
alter table public.contas_consumo enable row level security;
alter table public.config_lembretes enable row level security;
alter table public.envios_lembrete enable row level security;
alter table public.auditoria enable row level security;
alter table public.tentativas_acesso enable row level security;

-- Função auxiliar: papel do usuário logado
create or replace function public.meu_papel() returns text
language sql stable as $$
  select papel from public.profiles where id = auth.uid();
$$;
create or replace function public.sou_admin() returns boolean
language sql stable as $$ select public.meu_papel() = 'admin'; $$;

-- Perfis: cada um vê o próprio; admin vê todos
create policy "perfil proprio ou admin" on public.profiles
  for select using (id = auth.uid() or public.sou_admin());
create policy "admin gerencia perfis" on public.profiles
  for all using (public.sou_admin()) with check (public.sou_admin());

-- Imóveis: admin vê todos; locador só os seus (proprietario_id)
create policy "imoveis admin" on public.imoveis
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "imoveis locador" on public.imoveis
  for select using (proprietario_id = auth.uid());

-- Contratos: admin tudo; locador só os seus; inquilino só o seu
create policy "contratos admin" on public.contratos
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "contratos locador" on public.contratos
  for select using (locador_id = auth.uid());
create policy "contratos inquilino" on public.contratos
  for select using (inquilino_id = auth.uid());

-- Cobranças/boletos/repasses/chamados/consumo: admin tudo;
-- locador e inquilino só os do seu contrato (via contrato)
create policy "cobrancas admin" on public.cobrancas
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "cobrancas partes" on public.cobrancas
  for select using (exists (
    select 1 from public.contratos c where c.id = cobrancas.contrato_id
    and (c.locador_id = auth.uid() or c.inquilino_id = auth.uid())));

create policy "boletos admin" on public.boletos
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "boletos inquilino" on public.boletos
  for select using (exists (
    select 1 from public.cobrancas cb join public.contratos c on c.id = cb.contrato_id
    where cb.id = boletos.cobranca_id and c.inquilino_id = auth.uid()));

create policy "repasses admin" on public.repasses
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "repasses locador" on public.repasses
  for select using (exists (
    select 1 from public.contratos c where c.id = repasses.contrato_id
    and c.locador_id = auth.uid()));

create policy "chamados admin" on public.chamados
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "chamados partes" on public.chamados
  for select using (exists (
    select 1 from public.contratos c where c.id = chamados.contrato_id
    and (c.locador_id = auth.uid() or c.inquilino_id = auth.uid())));
-- inquilino pode abrir chamado no próprio contrato
create policy "chamados inquilino cria" on public.chamados
  for insert with check (exists (
    select 1 from public.contratos c where c.id = chamados.contrato_id
    and c.inquilino_id = auth.uid()));

create policy "chamado_msg admin" on public.chamado_mensagens
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "chamado_msg partes" on public.chamado_mensagens
  for select using (exists (
    select 1 from public.chamados ch join public.contratos c on c.id = ch.contrato_id
    where ch.id = chamado_mensagens.chamado_id
    and (c.locador_id = auth.uid() or c.inquilino_id = auth.uid())));

create policy "consumo admin" on public.contas_consumo
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "consumo partes" on public.contas_consumo
  for select using (exists (
    select 1 from public.contratos c where c.id = contas_consumo.contrato_id
    and (c.locador_id = auth.uid() or c.inquilino_id = auth.uid())));

create policy "contas_rec admin" on public.contas_recebimento
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "contas_rec locador" on public.contas_recebimento
  for select using (proprietario_id = auth.uid());

-- Lembretes/config/auditoria: só admin (leitura de auditoria só admin)
create policy "lembretes admin" on public.config_lembretes
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "envios admin" on public.envios_lembrete
  for all using (public.sou_admin()) with check (public.sou_admin());
create policy "auditoria admin le" on public.auditoria
  for select using (public.sou_admin());
create policy "auditoria insere" on public.auditoria
  for insert with check (true);

-- Tentativas de acesso: só via função do servidor / service role.
-- Nenhuma policy de leitura para o cliente: bloqueio é aplicado no app
-- antes do login, com a service key (nunca no navegador).
