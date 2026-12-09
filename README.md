# Hissa

Lesson booking, WhatsApp reminders and payment tracking for private tutors in Morocco.

## Run it locally

```
npm install
npm run dev
```

No account or configuration is needed. Without `DATABASE_URL` the app uses an embedded Postgres
stored in `.data/` and loads demo data on first start. WhatsApp messages are printed in the
terminal instead of being sent, and the login code is shown on screen.

| Log in with | You get |
| --- | --- |
| `06 00 00 00 01` | Karim, guitar teacher in Casablanca, Pro+, 10 students, a month of sessions and payments |
| `06 00 00 00 02` | Salma, maths tutor on the Free plan, already at the 5-student limit |
| `06 00 00 00 00` | The admin panel (`/admin`) |
| any other 06/07 number | A new teacher: the 3-step setup wizard |

Karim's public booking page is `/karim-guitare`.

```
npm test          # balances, reminders, timezone, RLS, translations (60 tests)
npm run typecheck
npm run db:seed   # re-create the demo teachers (stop `npm run dev` first)
```

## Folder structure

```
supabase/migrations/0001_init.sql   schema + Row Level Security policies
messages/{fr,ar,en}.json            UI translations (Arabic is RTL)
src/lib/
  balance.ts        money rules (pure, tested)
  reminders.ts      which reminder is due when (pure, tested)
  reminder-job.ts   the cron job: claim, send, record
  time.ts           Africa/Casablanca maths, Ramadan clock change included
  slots.ts          open slots = availability rules minus booked sessions
  phone.ts money.ts Moroccan formats
  plans.ts          Free / Pro / Pro+ limits, billing seam
  messaging/        MessagingService interface, WhatsApp Cloud + console providers, templates
  db/index.ts       asTeacher() (RLS enforced) and asService() (privileged)
  service.ts        sessions, packages, balances, confirmations
  seed.ts           demo data
src/app/
  login, onboarding                 phone + OTP, setup wizard
  [slug]                            public booking page
  r/[token]                         student's confirm / cancel link
  (app)/today calendar students money dashboard settings upgrade
  admin                             teachers, plans, message templates
  api/cron/reminders                called every 5 minutes
  wa                                one-tap WhatsApp renewal / payment reminder
  actions/                          server actions
tests/
```

## How the important parts work

**Tenancy (RLS).** Every teacher request runs in a transaction that sets `app.teacher_id` and
switches to the `app_teacher` role. Policies then restrict every table to that teacher, so a
forgotten `WHERE` cannot leak data. Composite foreign keys stop a row from pointing at another
teacher's student, and column grants stop a teacher from changing their own plan.
`tests/db.test.ts` attacks all of this against a real Postgres.

**Reminders.** `/api/cron/reminders` looks at scheduled sessions in the next 24h. A reminder is
*claimed* by inserting its row in `messages`; a unique index on `(session_id, type)` makes a second
claim a no-op, so overlapping or repeated runs cannot send twice. A failed send is recorded and not
retried. Moving a session detaches its old reminders so the new time gets fresh ones.

**Money.** `balance = packages sold + chargeable sessions not covered by a package - payments`.
Marking a session Done (or No-show, if "charge no-shows" is on) takes one session from the active
package; undoing gives it back. One function computes balances everywhere.

**Time.** Everything is stored in UTC and converted with the IANA zone, never a fixed offset, so
18:00 stays 18:00 on the wall clock when Morocco moves to UTC+0 for Ramadan.

## Deploying (Vercel + Supabase)

1. Create a Supabase project, copy the **Transaction pooler** connection string into `DATABASE_URL`.
2. `npm run db:migrate` (applies `supabase/migrations`).
3. Set the variables from `.env.example` in Vercel. `SESSION_SECRET`, `CRON_SECRET`, `APP_URL` and
   `ADMIN_PHONES` are required in production.
4. Deploy. `vercel.json` schedules the reminder job every 5 minutes.
   Vercel's Hobby plan only runs crons daily: use the Pro plan, or Supabase `pg_cron` + `pg_net`
   calling the same URL with `Authorization: Bearer $CRON_SECRET`.

### WhatsApp

Set `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_ID` to switch from the console provider to the WhatsApp
Business Cloud API. Meta only delivers business-initiated messages through approved templates:
register `hissa_otp` and `hissa_<type>_<lang>` for the types and languages in
`src/lib/messaging/templates.ts`, with the variables in the order listed in `TEMPLATE_VARS`.
Darija has no Meta language code, so register the `_ary` templates under `fr`.

Until WhatsApp is configured nobody can receive a login code in production. `HISSA_DEMO_OTP=true`
shows the code on screen and must only be used on a demo deployment.

To use Twilio or SMS instead, implement `MessagingService` and return it from `getMessaging()`.

### Billing

Manual for the MVP: the upgrade page shows the RIB (`BANK_*` variables) and an admin sets the plan
and expiry in `/admin`. `setPlanAction` is the single place a plan changes; a CMI or Stripe webhook
would call the same update (see `BillingProvider` in `src/lib/plans.ts`).

## Choices that differ from the brief

- **Auth is the app's own phone OTP, not Supabase Auth.** Supabase phone auth needs a paid SMS
  provider; the app already has WhatsApp. RLS works the same way, keyed on a session variable.
- **The database is reached with SQL (`postgres` driver), not `supabase-js`.** This is what lets the
  same schema and policies run locally and in tests with no Docker and no account.
- **Renewal and payment reminders open the teacher's own WhatsApp** with the message pre-written
  (editable, free, from the number the family already knows) instead of going through the API.
- **Photos are shrunk in the browser** to a ~15 KB image stored with the profile: no storage service.
- **Reschedule is by editing** date and time on the session, not drag and drop.
- Sessions have one extra status, `pending`, for teachers who approve bookings manually.
