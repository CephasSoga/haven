-- Haven: plans (Free and Haven Plus) and how much of the monthly AI allowance each person has used.
-- Paste this whole file into your Supabase project's SQL editor and press Run, after schema.sql. Safe to run again.
--
-- Only Haven's server functions (with the service role key) change these rows: a signed-in person can read their
-- own plan and usage, never write them. Payments (Paddle, Google Play) set the plan through webhooks.

create table if not exists public.plans (
  user_id     uuid        primary key references auth.users (id) on delete cascade,
  plan        text        not null default 'free' check (plan in ('free', 'plus')),
  -- active, trialing, past_due, canceled… as the payment provider reports it
  status      text        not null default 'active',
  -- paddle | play | manual (given by hand, e.g. to a tester)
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

-- Which subscription the row follows, whether it's set to end instead of renewing, and when the payment provider's
-- latest news about it happened (its messages can arrive late or out of order).
alter table public.plans add column if not exists subscription_id text;
alter table public.plans add column if not exists ending boolean not null default false;
alter table public.plans add column if not exists event_at timestamptz;

-- Plus bought while Haven tried out Stripe, which only ever ran in test mode: back to Free.
update public.plans set plan = 'free', status = 'active', source = null, customer_id = null, renews_at = null where source = 'stripe';

-- Records what the payment provider says about a subscription, in one step. Older news than what's already recorded
-- is ignored, and so is the end of a previous subscription when the person has since started another.
create or replace function public.record_subscription(
  p_user uuid, p_status text, p_source text, p_customer text, p_subscription text, p_renews timestamptz, p_ending boolean, p_event timestamptz
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.plans (user_id, plan, status, source, customer_id, subscription_id, renews_at, ending, event_at, updated_at)
  values (p_user, 'plus', p_status, p_source, p_customer, p_subscription, p_renews, p_ending, p_event, now())
  on conflict (user_id) do update
    set plan = excluded.plan, status = excluded.status, source = excluded.source, customer_id = excluded.customer_id,
        subscription_id = excluded.subscription_id, renews_at = excluded.renews_at, ending = excluded.ending,
        event_at = excluded.event_at, updated_at = excluded.updated_at
    where (plans.event_at is null or plans.event_at <= excluded.event_at)
      and (plans.subscription_id is null
           or plans.subscription_id = excluded.subscription_id
           or excluded.status in ('active', 'trialing', 'past_due'));
$$;

revoke all on function public.record_subscription(uuid, text, text, text, text, timestamptz, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.record_subscription(uuid, text, text, text, text, timestamptz, boolean, timestamptz) to service_role;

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
