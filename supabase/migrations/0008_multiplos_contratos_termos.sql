-- Lucas Imóveis X — Administração de Locações (standalone)
-- Migration 0008: vários contratos por imóvel + termos nos anexos.
--
-- Rodar no SQL Editor do Supabase (New query > Run). Pode rodar mais
-- de uma vez sem erro. Rode ANTES de publicar o código novo: o app
-- passa a gravar a coluna `tipo` em contratos e o valor 'termo' em
-- anexos_contrato.
--
-- Um imóvel pode ter até 3 contratos ativos ao mesmo tempo, um de cada
-- tipo (locação, administração e intermediação). Só a locação gera
-- cobranças, lembretes, código de portal e eventos de chaves/laudo na
-- agenda; administração e intermediação são documentais. Linhas antigas
-- ficam com tipo 'locacao' (default), então nada do que já existe muda.

-- ---------------------------------------------------------------- contratos
alter table public.contratos
  add column if not exists tipo text not null default 'locacao'
  check (tipo in ('locacao', 'administracao', 'intermediacao'));

-- O contrato nasce "aguardando chaves" e só vira "ativo" na entrega das
-- chaves. Só o ativo gera cobranças, lembretes e portal.
alter table public.contratos
  drop constraint if exists contratos_status_check;
alter table public.contratos
  add constraint contratos_status_check
  check (status in ('ativo', 'aguardando_chaves', 'encerrado'));

-- ---------------------------------------------------------------- imóveis
-- Interruptor Ativo/Inativo do imóvel (só marcação na lista: imóvel
-- inativo continua podendo receber contrato, que é criado antes das chaves).
alter table public.imoveis
  add column if not exists ativo boolean not null default true;

-- ---------------------------------------------------------------- anexos
-- O nome do check gerado pelo Postgres é anexos_contrato_tipo_documento_check.
alter table public.anexos_contrato
  drop constraint if exists anexos_contrato_tipo_documento_check;
alter table public.anexos_contrato
  add constraint anexos_contrato_tipo_documento_check
  check (tipo_documento in ('locacao', 'administracao', 'intermediacao', 'termo', 'outro'));
