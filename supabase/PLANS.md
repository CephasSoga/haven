# Haven AI and Haven Plus: server setup

Everything that runs on the device stays free. AI (assistant, meeting notes, Ask in the reader, Morning brief,
decisions, learning coach, bank-line sorting) and cloud transcription run through Haven's server with Haven's keys,
within a monthly allowance: small on Free, large on Plus. People can still use their own API key (Settings → AI →
"Use your own API key"), which bypasses the allowance.

## 1. Database

In the Supabase SQL editor, run `schema.sql` (if not done already), then `plans.sql`. Safe to run again.

## 2. Secrets

Set them once (Supabase dashboard → Edge Functions → Secrets, or the CLI):

```
npx supabase secrets set --project-ref <ref> \
  ANTHROPIC_API_KEY=sk-ant-… \
  GROQ_API_KEY=gsk_… \
  PLUS_PRICE_LABEL="$6 a month"
```

| Secret | What it does | Default |
| --- | --- | --- |
| `HAVEN_AI_PROVIDER` | `anthropic`, `openai` or `groq` | `anthropic` |
| `HAVEN_AI_MODEL` | Model for most requests | `claude-opus-5-5` |
| `HAVEN_AI_MODEL_LIGHT` | Optional cheaper model for quick jobs (requests the app marks low effort) | same as above |
| `AI_PRICES` | JSON `{"model": [in, out]}` in $ per million tokens, for models not built in | Claude Opus/Sonnet/Haiku 5.5 built in |
| `FREE_AI_USD` / `PLUS_AI_USD` | Monthly AI allowance, in what the AI costs Haven | 0.30 / 5 |
| `FREE_AUDIO_MINUTES` / `PLUS_AUDIO_MINUTES` | Monthly transcription minutes | 30 / 1200 |
| `HAVEN_STT_PROVIDER` | `groq` or `openai` for transcription | `groq` when `GROQ_API_KEY` is set |
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` | Turn on the "Get Haven Plus" button | — |
| `STRIPE_WEBHOOK_SECRET` | Lets Stripe switch plans on and off | — |
| `BILLING_RETURN_URL` | A page on your site ("You're all set — go back to Haven") shown after paying | — |
| `PLUS_PRICE_LABEL` | Price shown on the button | — |

Allowances count what each request actually cost Haven, so they hold whatever model you choose. With the default
model (Claude Opus 5.5, $4 / $20 per million tokens) the free $0.30 is roughly 5–10 assistant messages; with
Claude Haiku 5.5 ($0.10 / $0.50) the same amount goes about 40 times further. Pick the model and allowances
together, keeping Plus's AI allowance well under its price.

## 3. Functions

```
npx supabase functions deploy ai transcribe plan billing feed account --project-ref <ref>
npx supabase functions deploy stripe-webhook --no-verify-jwt --project-ref <ref>
```

`account` deletes an account from Settings → Account → Delete account (required by Google Play): it deletes the
person's Stripe customer (ending Plus at once), their book files and the account, with all its rows.

Supabase stops a function after 150 s on the free tier (400 s on paid plans). The longest requests (decision
analysis, long meetings) can take a few minutes, so a paid Supabase plan is advisable once people use them.

`feed` reads news and podcast feeds for the web app (browsers can't read most feeds directly); the installed apps
don't need it.

## 4. Stripe (Windows, web, and the APK)

1. Create a product "Haven Plus" with a recurring price; copy the price id (`price_…`) into `STRIPE_PRICE_ID`.
2. Developers → API keys: copy the secret key into `STRIPE_SECRET_KEY`.
3. Developers → Webhooks → add endpoint `https://<ref>.supabase.co/functions/v1/stripe-webhook` with
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`; copy its
   signing secret into `STRIPE_WEBHOOK_SECRET`.
4. Settings → Billing → Customer portal: turn it on (it's where people cancel or change their card).

Test everything in Stripe's test mode first (test keys, test card 4242 4242 4242 4242).

## 5. Google Play (later step)

The build now makes `Haven_<version>.aab` (Actions → the run → Artifacts → `play-bundle`) for the Play Console.
Subscriptions bought inside a Play Store app generally have to go through Google Play Billing; that needs a native
billing plugin in the app and a second webhook (or RevenueCat in front of both stores). Until it's done, the Play
listing can be free-only, with Plus bought on the web.

## Giving someone Plus by hand

```sql
insert into public.plans (user_id, plan, status, source)
values ('<user id>', 'plus', 'active', 'manual')
on conflict (user_id) do update set plan = 'plus', status = 'active', source = 'manual';
```
