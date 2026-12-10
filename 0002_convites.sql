-- Lucas Imóveis X — Convites (0002)
-- Para o Lucas NÃO precisar criar manualmente a conta de cada pessoa:
-- ele gera um código, manda o link, e a pessoa cria a própria conta.
-- Rodar no SQL Editor do Supabase depois da 0001 (ou `supabase db push`).
--
-- Segurança: a tabela `convites` NÃO é legível nem gravável direto pelo
-- navegador (nenhuma policy para anon). Tudo passa por duas funções
-- SECURITY DEFINER abaixo:
--   consultar_convite(codigo) -> só devolve papel, e-mail permitido,
--     expiração e status — nada de dados de outras pessoas.
--   resgatar_convite(codigo, nome, telefone) -> valida o convite no
--     servidor (uso único, expiração, revogação, e-mail permitido),
--     cria o profile com o papel do convite e vincula contrato/imóvel.
-- Sem isso, um visitante poderia se dar papel de admin sozinho.

-- ---------------------------------------------------------------- convites
create table if not exists public.convites (
  id bigint generated always as identity primary key,
  codigo text not null unique, -- 8 caracteres, sem 0/O/1/I/L para não confundir
  papel text not null check (papel in ('admin','locador','inquilino')),
  email_permitido text, -- opcional: se preenchido, só esse e-mail pode usar
  nome_sugerido text, -- opcional: nome que aparece na página de cadastro
  contrato_id bigint references public.contratos(id) on delete set null,
  imovel_id bigint references public.imoveis(id) on delete set null,
  expira_em timestamptz not null default (now() + interval '7 days'),
  usado_em timestamptz,
  usado_por uuid references auth.users(id) on delete set null,
  revogado boolean not null default false,
  criado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists convites_codigo_idx on public.convites (codigo);

alter table public.convites enable row level security;

-- Só admin vê e gerencia convites. Visitante anônimo não lê nada direto:
-- a validade do código é consultada só pela função consultar_convite.
create policy "convites admin" on public.convites
  for all using (public.sou_admin()) with check (public.sou_admin());

-- ---------------------------------------------------------------- consultar (público, só o essencial)
create or replace function public.consultar_convite(p_codigo text)
returns table (
  papel text,
  email_permitido text,
  expira_em timestamptz,
  status text,
  contrato_id bigint,
  imovel_id bigint
)
language sql stable security definer
set search_path = public as $$
  select
    c.papel,
    c.email_permitido,
    c.expira_em,
    case
      when c.revogado then 'revogado'
      when c.usado_em is not null then 'usado'
      when c.expira_em <= now() then 'expirado'
      else 'pendente'
    end,
    c.contrato_id,
    c.imovel_id
  from public.convites c
  where c.codigo = upper(trim(p_codigo));
$$;
revoke all on function public.consultar_convite(text) from public;
grant execute on function public.consultar_convite(text) to anon, authenticated;

-- ---------------------------------------------------------------- resgatar (uso único, no servidor)
create or replace function public.resgatar_convite(p_codigo text, p_nome text, p_telefone text)
returns text
language plpgsql security definer
set search_path = public as $$
declare
  v public.convites%rowtype;
  v_uid uuid;
  v_email text;
begin
  select * into v from public.convites
  where codigo = upper(trim(p_codigo))
  for update;

  if not found then
    raise exception 'Convite inválido.';
  end if;
  if v.revogado then
    raise exception 'Convite revogado. Peça um novo código ao responsável.';
  end if;
  if v.usado_em is not null then
    raise exception 'Convite já usado.';
  end if;
  if v.expira_em <= now() then
    raise exception 'Convite expirado. Peça um novo código ao responsável.';
  end if;

  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Faça login antes de concluir o cadastro.';
  end if;
  select email into v_email from auth.users where id = v_uid;
  if v.email_permitido is not null and lower(trim(v.email_permitido)) <> lower(v_email) then
    raise exception 'Este convite é para outro e-mail.';
  end if;

  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'Você já tem uma conta criada. Entre com e-mail e senha.';
  end if;

  insert into public.profiles (id, nome, telefone, email, papel, responsavel, ativo)
  values (v_uid, trim(p_nome), nullif(trim(p_telefone), ''), v_email, v.papel, false, true);

  -- Vincula contrato / imóvel, sem sobrescrever um vínculo já existente.
  if v.papel = 'inquilino' and v.contrato_id is not null then
    update public.contratos set inquilino_id = v_uid
    where id = v.contrato_id and inquilino_id is null;
  end if;
  if v.papel = 'locador' and v.contrato_id is not null then
    update public.contratos set locador_id = v_uid
    where id = v.contrato_id and locador_id is null;
  end if;
  if v.papel = 'locador' and v.imovel_id is not null then
    update public.imoveis set proprietario_id = v_uid
    where id = v.imovel_id and proprietario_id is null;
  end if;

  update public.convites set usado_em = now(), usado_por = v_uid where id = v.id;
  return v.papel;
end;
$$;
revoke all on function public.resgatar_convite(text, text, text) from public;
grant execute on function public.resgatar_convite(text, text, text) to authenticated;
