create table if not exists public.messages (
  id bigint generated always as identity primary key,
  room text not null default 'general' check (room in ('general', 'soporte', 'offtopic')),
  username text not null check (char_length(trim(username)) between 2 and 20),
  content text not null check (char_length(trim(content)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_room_id on public.messages (room, id desc);

alter table public.messages enable row level security;

create policy "Lectura pública de mensajes"
  on public.messages
  for select
  using (true);

create policy "Envío público de mensajes"
  on public.messages
  for insert
  with check (true);

alter publication supabase_realtime add table public.messages;