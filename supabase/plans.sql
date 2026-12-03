-- Haven: plans (Free and Haven Plus) and how much of the monthly AI allowance each person has used.
-- Paste this whole file into your Supabase project's SQL editor and press Run, after schema.sql. Safe to run again.
--
-- Only Haven's server functions (with the service role key) change these rows: a signed-in person can read their
-- own plan and usage, never write them. Payments (Stripe, Google Play) set the plan through webhooks.

create table if not exists public.plans (
  user_id     uuid        primary key references auth.users (id) on delete cascade,
  plan        text        not null default 'free' check (plan in ('free', 'plus')),
  -- active, trialing, past_due, canceled… as the payment provider reports it
  status      text        not null default 'active',
  -- stripe | play | manual (given by hand, e.g. to a tester)
  source      text,
  customer_id text,
  renews_at   timestamptz,
  updated_at  timestamptz not null default now()
);

alter table public.plans enable row level security;

drop policy if exists "Users read their own plan" on public.plans;
create policy "Users read their own plan" on public.plans
  for select using (auth.uid() = user_id);

create index if not exists plans_customer on public.plans (customer_id);

-- One row per person per month. Cost is what the AI services charged Haven, in millionths of a dollar.
create table if not exists public.ai_usage (
  user_id       uuid   not null references auth.users (id) on delete cascade,
  month         text   not null,
  cost_micros   bigint not null default 0,
  requests      int    not null default 0,
  audio_seconds int    not null default 0,
  primary key (user_id, month)
);

alter table public.ai_usage enable row level security;

drop policy if exists "Users read their own AI usage" on public.ai_usage;
create policy "Users read their own AI usage" on public.ai_usage
  for select using (auth.uid() = user_id);

-- Adds one request's cost (and audio) to this month's row, in one step even when requests overlap.
create or replace function public.record_ai_use(p_user uuid, p_month text, p_cost bigint, p_audio int default 0)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.ai_usage (user_id, month, cost_micros, requests, audio_seconds)
  values (p_user, p_month, greatest(p_cost, 0), 1, greatest(p_audio, 0))
  on conflict (user_id, month) do update
    set cost_micros   = ai_usage.cost_micros + greatest(excluded.cost_micros, 0),
        requests      = ai_usage.requests + 1,
        audio_seconds = ai_usage.audio_seconds + greatest(excluded.audio_seconds, 0);
$$;

revoke all on function public.record_ai_use(uuid, text, bigint, int) from public, anon, authenticated;
grant execute on function public.record_ai_use(uuid, text, bigint, int) to service_role;
