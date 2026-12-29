-- Smart Expense & Budget Splitter (WEB-16): database setup for a NEW Supabase project.
-- Run the whole file once in the SQL Editor.

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (trim(name) <> ''),
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (trim(name) <> ''),
  unique (group_id, name),
  unique (group_id, id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  paid_by uuid,
  title text not null check (trim(title) <> ''),
  amount numeric(12,2) not null check (amount > 0),
  category text not null default 'Other',
  expense_date date not null default current_date,
  receipt_note text,
  created_at timestamptz not null default now(),
  unique (group_id, id),
  foreign key (group_id, paid_by) references public.members(group_id, id),
  check ((group_id is null) = (paid_by is null))
);

create table public.expense_participants (
  expense_id uuid not null,
  member_id uuid not null,
  group_id uuid not null,
  primary key (expense_id, member_id),
  foreign key (group_id, expense_id)
    references public.expenses(group_id, id) on delete cascade,
  foreign key (group_id, member_id)
    references public.members(group_id, id) deferrable initially deferred
);

alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_participants enable row level security;

create policy "own groups" on public.groups
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "members of own groups" on public.members
  for all to authenticated
  using (exists (select 1 from public.groups g
                 where g.id = group_id and g.user_id = auth.uid()))
  with check (exists (select 1 from public.groups g
                      where g.id = group_id and g.user_id = auth.uid()));

create policy "own expenses" on public.expenses
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (group_id is null or exists (select 1 from public.groups g
                                     where g.id = group_id and g.user_id = auth.uid()))
  );

create policy "participants of own groups" on public.expense_participants
  for all to authenticated
  using (exists (select 1 from public.groups g
                 where g.id = group_id and g.user_id = auth.uid()))
  with check (exists (select 1 from public.groups g
                      where g.id = group_id and g.user_id = auth.uid()));

grant select, insert, update, delete
  on public.groups, public.members, public.expenses, public.expense_participants
  to authenticated;

create or replace function public.save_expense(
  p_id uuid, p_title text, p_amount numeric, p_category text, p_date date,
  p_note text, p_group_id uuid, p_paid_by uuid, p_participants uuid[]
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := p_id;
begin
  if p_group_id is not null and coalesce(cardinality(p_participants), 0) = 0 then
    raise exception 'Choose at least one participant';
  end if;

  if v_id is null then
    insert into public.expenses (title, amount, category, expense_date, receipt_note, group_id, paid_by)
    values (p_title, p_amount, p_category, p_date, p_note, p_group_id, p_paid_by)
    returning id into v_id;
  else
    delete from public.expense_participants where expense_id = v_id;
    update public.expenses set title = p_title, amount = p_amount, category = p_category,
      expense_date = p_date, receipt_note = p_note, group_id = p_group_id, paid_by = p_paid_by
    where id = v_id;
    if not found then raise exception 'Expense not found'; end if;
  end if;

  if p_group_id is not null then
    insert into public.expense_participants (expense_id, member_id, group_id)
    select v_id, m, p_group_id from unnest(p_participants) as m;
  end if;
  return v_id;
end $$;

revoke execute on function public.save_expense from public, anon;
grant execute on function public.save_expense to authenticated;
