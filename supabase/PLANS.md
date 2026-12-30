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
| `PADDLE_API_KEY`, `PADDLE_PRICE_ID` | Turn on the "Get Haven Plus" button. The key also picks the sandbox (`pdl_sdbx_…`) or real payments (`pdl_live_…`) | — |
| `PADDLE_WEBHOOK_SECRET` | Lets Paddle switch plans on and off | — |
| `PLUS_PRICE_LABEL` | Price shown on the button | — |

Allowances count what each request actually cost Haven, so they hold whatever model you choose. With the default
model (Claude Opus 5.5, $4 / $20 per million tokens) the free $0.30 is roughly 5–10 assistant messages; with
Claude Haiku 5.5 ($0.10 / $0.50) the same amount goes about 40 times further. Pick the model and allowances
together, keeping Plus's AI allowance well under its price.

## 3. Functions

```
npx supabase functions deploy ai transcribe plan billing feed account --project-ref <ref>
npx supabase functions deploy paddle-webhook --no-verify-jwt --project-ref <ref>
```

`account` deletes an account from Settings → Account → Delete account (required by Google Play): it cancels the
person's Paddle subscription (ending Plus at once), and deletes their book files and the account, with all its rows.

Supabase stops a function after 150 s on the free tier (400 s on paid plans). The longest requests (decision
analysis, long meetings) can take a few minutes, so a paid Supabase plan is advisable once people use them.

`feed` reads news and podcast feeds for the web app (browsers can't read most feeds directly); the installed apps
don't need it.

## 4. Paddle (Windows, web, and the APK)

Paddle is the seller of Haven Plus: it takes the payment, handles tax and receipts, and pays Haven out. Do all of this
in the sandbox first (https://sandbox-vendors.paddle.com/signup, a separate account that needs no approval), then again in the live account.

1. Catalog → Products: create "Haven Plus" with a monthly price; copy the price id (`pri_…`) into `PADDLE_PRICE_ID`.
2. Settings → Authentication → API keys: create an API key that can write customers, customer portal sessions,
   transactions and subscriptions, and read customers and subscriptions. It goes in `PADDLE_API_KEY`. Mind its expiry
   date: payments stop when it lapses, so replace it before then.
3. The same page → Client-side tokens: create one. The live account's is in `.github/workflows/web.yml` (it's public by
   design); to use another, such as the sandbox's, save it as the GitHub repository variable `PADDLE_CLIENT_TOKEN`, then re-run "Web app".
4. Checkout → Checkout settings → Default payment link: `https://use-haven.app/pay.html`. In the live account the domain
   has to be approved first.
5. Developer tools → Notifications: add `https://<ref>.supabase.co/functions/v1/paddle-webhook` with all the
   `subscription.*` events; copy its secret key into `PADDLE_WEBHOOK_SECRET`.

Test in the sandbox with card 4242 4242 4242 4242, any later date and CVC 100. No real money moves.

Before going live, clear what the sandbox left behind, because the live account doesn't know its customers:

```sql
update public.plans set plan = 'free', status = 'active', source = null, customer_id = null, subscription_id = null,
  renews_at = null, ending = false, event_at = null where source = 'paddle' or customer_id like 'ctm_%';
```

## 5. Google Play (later step)

The build now makes `Haven_<version>.aab` (Actions → the run → Artifacts → `play-bundle`) for the Play Console.
Subscriptions bought inside a Play Store app generally have to go through Google Play Billing; that needs a native
billing plugin in the app and a second webhook (or RevenueCat in front of both stores). Until it's done, the Play
listing can be free-only, with Plus bought on the web.

## Messages from the Haven team

Run `messages.sql` once in the SQL editor. After that, a message to everyone is a row in Table Editor → `messages`:
write a title and body, tick `published`, and it appears on people's Today page (no new version needed). It can have a
button (`link_url`: `https://…` or a place in Haven such as `/recap`), be a `card` or a `popup`, and be limited to a
platform, to Free or Plus, to dates, or to one person (`only_for`, to try it on yourself first). The file explains each
column.

## Giving someone Plus by hand

```sql
insert into public.plans (user_id, plan, status, source)
values ('<user id>', 'plus', 'active', 'manual')
on conflict (user_id) do update set plan = 'plus', status = 'active', source = 'manual';
```
