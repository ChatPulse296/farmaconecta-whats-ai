-- wa_messages: historico de conversas WhatsApp por telefone
create table if not exists public.wa_messages (
  id          uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  phone       text not null,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_wa_messages_lookup
  on public.wa_messages (pharmacy_id, phone, created_at desc);

alter table public.wa_messages enable row level security;

drop policy if exists wa_messages_tenant on public.wa_messages;
create policy wa_messages_tenant on public.wa_messages
  for all
  using  (pharmacy_id in (select public.current_pharmacy_ids()))
  with check (pharmacy_id in (select public.current_pharmacy_ids()));