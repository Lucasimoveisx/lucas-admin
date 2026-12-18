-- Reorganização 17/12/2026: estado do boleto do seguro como dado
-- estruturado (não só texto na observação) e destino "registro" para
-- chamado que é só apontamento na vistoria. Idempotente.
-- Não envia nada, não gera acesso/convite/cobrança e não liga lembrete.

alter table public.seguros
  add column if not exists segurada_nome text,
  add column if not exists status_pagamento text not null default 'a_confirmar',
  add column if not exists vencimento_premio date;

alter table public.seguros drop constraint if exists seguros_status_pagamento_check;
alter table public.seguros add constraint seguros_status_pagamento_check
  check (status_pagamento in ('nao_pago', 'pago', 'a_confirmar'));

create index if not exists seguros_pagamento_idx
  on public.seguros (status_pagamento, vencimento_premio);

alter table public.chamados drop constraint if exists chamados_destino_acompanhamento_check;
alter table public.chamados add constraint chamados_destino_acompanhamento_check
  check (destino_acompanhamento is null or destino_acompanhamento in
    ('porto', 'proprietario', 'sindico', 'registro', 'prestador', 'outro'));

grant select, insert, update, delete on public.seguros to authenticated;
grant select, insert, update, delete on public.chamados to authenticated;
