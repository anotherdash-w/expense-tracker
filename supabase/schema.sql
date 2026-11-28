-- รันไฟล์นี้ใน Supabase > SQL Editor ครั้งเดียว
-- หนึ่งแถว = หนึ่งเดือนของหนึ่งผู้ใช้ (data = { opening, tx: [...] })
create table if not exists public.months (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month_key  text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, month_key)
);

alter table public.months enable row level security;

create policy "months_select_own" on public.months
  for select using ((select auth.uid()) = user_id);
create policy "months_insert_own" on public.months
  for insert with check ((select auth.uid()) = user_id);
create policy "months_update_own" on public.months
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "months_delete_own" on public.months
  for delete using ((select auth.uid()) = user_id);
