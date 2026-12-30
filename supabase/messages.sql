-- Haven: messages from the Haven team, shown on everyone's Today page.
-- Paste this whole file into your Supabase project's SQL editor and press Run, after schema.sql. Safe to run again.
--
-- To send one: Table Editor → messages → Insert row. Fill in the title (and body), leave the rest as it is, and
-- tick `published`. Open apps pick it up within 15 minutes, or when someone comes back to Haven. To take it down,
-- untick `published`.
--
-- To see it yourself first: put your own user id (Authentication → Users) in `only_for` and tick `published`.
-- Clear `only_for` to send it to everyone. (If you closed your test, it stays closed for you.)

create table if not exists public.messages (
  id         uuid        primary key default gen_random_uuid(),
  title      text        not null check (length(trim(title)) between 1 and 120),
  -- Plain text; line breaks are kept
  body       text        not null default '' check (length(body) <= 2000),
  -- An optional button: a web page (https://…) or a place in Haven (/recap, /settings, /calendar…)
  link_label text        check (length(link_label) <= 40),
  link_url   text        check (link_url ~ '^(https://|/([^/]|$))'),
  -- card: on the Today page until closed. popup: a dialog, shown once
  style      text        not null default 'card' check (style in ('card', 'popup')),
  platform   text        not null default 'all' check (platform in ('all', 'web', 'windows', 'android')),
  audience   text        not null default 'everyone' check (audience in ('everyone', 'free', 'plus')),
  -- Shown between these; empty ends_at: until you unpublish it
  starts_at  timestamptz not null default now(),
  ends_at    timestamptz default now() + interval '30 days',
  -- Only this person sees it (for trying it out); empty: everyone
  only_for   uuid        references auth.users (id) on delete cascade,
  published  boolean     not null default false,
  created_at timestamptz not null default now()
);

alter table public.messages enable row level security;

-- Signed-in people can read what's published, within its dates. Nobody can write from the app: only you, here.
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

drop policy if exists "People read current messages" on public.messages;
create policy "People read current messages" on public.messages
  for select to authenticated
  using (
    published
    and starts_at <= now()
    and (ends_at is null or ends_at > now())
    and (only_for is null or only_for = auth.uid())
  );
