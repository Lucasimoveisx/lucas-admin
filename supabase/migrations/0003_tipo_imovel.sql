-- Lucas Imóveis X — Administração de Locações (0003)
-- Tipos de imóvel + campos úteis (vagas e quartos).
-- Rodar no SQL Editor do Supabase depois da 0001 (ou `supabase db push`).
-- Idempotente: pode rodar mais de uma vez sem erro.
--
-- A coluna `tipo` já existe desde a 0001 (padrão 'apartamento'); aqui ela
-- só é garantida caso ainda não exista, e ganha a lista fechada de tipos:
-- apartamento, kitnet, casa, sobrado, cobertura, comercial, galpao, terreno.
--
-- O código novo funciona mesmo ANTES desta migration ser aplicada: o
-- cadastro de imóvel tenta gravar os campos novos e, se o banco ainda
-- não tiver a coluna, salva sem eles e avisa na tela.

alter table public.imoveis
  add column if not exists tipo text not null default 'apartamento',
  add column if not exists vagas_garagem int not null default 0,
  add column if not exists quartos int;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'imoveis_tipo_check') then
    alter table public.imoveis
      add constraint imoveis_tipo_check
      check (tipo in ('apartamento', 'kitnet', 'casa', 'sobrado', 'cobertura', 'comercial', 'galpao', 'terreno'));
  end if;
end $$;
