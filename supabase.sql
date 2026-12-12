-- Cole isto no Supabase: menu "SQL Editor" > New query > Run.
create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  pagamento_id text not null unique,      -- id do Pix na Bunni Pay
  pedido_ref text,
  produto_id text,
  produto_nome text,
  valor_centavos integer,
  status text not null default 'aguardando_pagamento',  -- aguardando_pagamento | pago | (os seus: em_preparo, entregue...)
  pago_em timestamptz,
  cliente_nome text,
  telefone text,
  cep text,
  rua text,
  numero text,
  complemento text,
  bairro text,
  cidade text,
  estado text,
  referencia text,
  endereco_em timestamptz
);

-- Segurança: ninguém de fora lê ou grava. Só o seu servidor (chave secreta).
alter table public.pedidos enable row level security;
revoke all on table public.pedidos from anon, authenticated;
grant select, insert, update, delete on table public.pedidos to service_role;
