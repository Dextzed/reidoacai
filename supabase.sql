-- Cole TUDO isto no Supabase: menu "SQL Editor" > New query > Run. Pode rodar de novo sem problema.

-- 1) Contas dos clientes (senha guardada só como hash, nunca em texto)
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  nome text not null,
  email text not null,
  telefone text not null,
  senha_hash text not null,
  cep text not null,
  rua text not null,
  numero text not null,
  complemento text,
  bairro text not null,
  cidade text not null,
  estado text not null,
  referencia text
);
create unique index if not exists clientes_email_unico on public.clientes (lower(email));

-- 2) Pedidos (cada pedido guarda uma cópia do endereço da época da compra)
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
alter table public.pedidos add column if not exists cliente_id uuid references public.clientes(id);

-- 3) Segurança: ninguém de fora lê ou grava. Só o seu servidor (chave secreta).
alter table public.clientes enable row level security;
alter table public.pedidos enable row level security;
revoke all on table public.clientes from anon, authenticated;
revoke all on table public.pedidos from anon, authenticated;
grant select, insert, update, delete on table public.clientes to service_role;
grant select, insert, update, delete on table public.pedidos to service_role;
