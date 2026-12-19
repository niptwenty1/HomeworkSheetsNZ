# HomeWorksheets — Apps Script → Next.js + Supabase migration

This repo contains the migration of the original Google Apps Script homework workflow into the Next.js app. The goal was to move generation, persistence and sending into the app and Supabase, and to run scheduled jobs on Vercel.

This README summarizes what changed, how the pieces fit together, the database schema, the server routes you can call, example requests, environment variables, and suggested cron schedules.

---

## High-level overview

- Frontend: remains the Next.js app (signup page, public pages).
- School selection: a searchable signup field reads open schools from Supabase; users can choose Other / homeschool. The list comes from the [Ministry of Education Schools Directory](https://www.educationcounts.govt.nz/directories/list-of-nz-schools) via [data.govt.nz](https://catalogue.data.govt.nz/dataset/directory-of-educational-institutions), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Backend / generation: server-side Claude call now lives in `app/lib/homeworkGeneration.ts` and is triggered by `POST /api/homework/generate-weekly`.
- Persistence: Supabase now stores students, curriculum, generated homework and send logs.
- Admin dashboard: the Schools panel groups signups by school, including a separate group for missing school names. Select a school to see its learners, then select a learner for their details.
- Sending: emails are sent through a provider-agnostic mail layer in `app/lib/email.ts`. Brevo SMTP is the default provider, with Gmail SMTP available as a manual fallback.
- Cron: Vercel scheduled routes call the server routes to generate and send homework.
 - Resend/Retry: resends are now flagged on the `signups` row (`resend` boolean and optional `resend_date`, `resend_reason`). The resend API marks a student for resend and the processor cron reads `signups` where `resend = true`.

---

## Files of interest

- `app/lib/homeworkGeneration.ts` — builds the Claude prompt and calls the Claude API, unchanged prompt logic.
- `app/lib/supabaseHomeworkData.ts` — Supabase helpers (students, curriculum, homework rows, sent email logging, resend helpers).
- `app/lib/homeworkEmail.ts` — builds HTML email and completion signature.
- `app/lib/email.ts` — provider-agnostic mail helper that uses Brevo SMTP by default and can switch to Gmail SMTP for manual fallback.
- `app/api/homework/generate-weekly/route.ts` — server route that triggers Claude and saves rows to Supabase.
- `app/api/cron/generate-weekly/route.ts` — cron trigger route that generates weekly homework directly across active year levels.
- `app/api/cron/send-homework/route.ts` — cron route that finds today's homework and sends emails to students.
- `app/api/homework/resend/route.ts` — API to enqueue a resend request for a specific student/date.
- `app/api/cron/process-resends/route.ts` — cron route that processes pending resends.
- `app/api/verify-parent-email/route.ts` — verifies parent email tokens and activates the signup.
- `db/supabase_tables.sql` — SQL schema additions: `homework_entries`, `sent_emails`, `curriculum_items` (and updated `signups`, `completions`). Note: `resend_requests` has been removed and resends are now flagged on `signups`.

---

## Supabase tables

- `signups` — students (child_name, email, year_level, difficulty_level, days, ...) now include resend fields: `resend` (boolean), `resend_date` (text), `resend_reason` (text), `resend_requested_at` (timestamptz)
- `homework_entries` — generated homework rows; columns match spreadsheet headers:
  - `date`, `day`, `maths_topic`, `maths_instructions`, `maths_questions` (array), `maths_word_problem`, `reading_title`, `reading_text`, `reading_questions` (array), `writing_type`, `writing_prompt`, `writing_word_count`, `grammar_topic`, `grammar_instruction`, `grammar_exercise`, `year_level`, `generated_at`
- `sent_emails` — records of send attempts: `email`, `name`, `year`, `date`, `status`, `provider_response`, `created_at`
- `curriculum_items` — migrated curriculum content (used by the Claude prompt)
- `claude_usage_logs` — per-run Claude token usage and status for weekly generation (`source_route`, `year_level`, `reference_date`, `input_tokens`, `output_tokens`, `total_tokens`, `status`, `error_message`)
- `completions` — previously existing table used when students click completion link

---

## Environment variables

Set the following in your deployment environment and in `.env` for local testing. Keep secrets secret.

- `SUPABASE_URL` — your Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` — service role key for server operations
- `MAIL_PROVIDER` — mail provider to use (`brevo` by default; set to `gmail` only for manual fallback)
- `BREVO_SMTP_LOGIN` — Brevo SMTP login
- `BREVO_SMTP_KEY` — Brevo SMTP key
- `GMAIL_USER` — Gmail account used for SMTP delivery
- `GMAIL_APP_PASSWORD` — Gmail app password for SMTP auth
- `MAILERLITE_API_KEY` — MailerLite API key used to sync each new signup as a subscriber
- `MAILERLITE_GROUP_ID` or `MAILERLITE_GROUP_IDS` — optional MailerLite group id (or comma-separated ids) used when adding subscribers
- `FROM_EMAIL` — sender email (used in the `From` field)
- `FROM_NAME` — optional display name shown in the `From` field (e.g. `Miss Mum - Home School`)
- `REPLY_TO_EMAIL` — reply-to address
- `EMAIL_NOTIFICATIONS_ENABLED` — optional channel toggle for cron summaries (`true` by default)
- `TELEGRAM_NOTIFICATIONS_ENABLED` — enable Telegram cron summaries (`false` by default)
- `TELEGRAM_SIGNUP_ALERTS_ENABLED` — enable Telegram alert on each successful signup (defaults to `TELEGRAM_NOTIFICATIONS_ENABLED`)
- `TELEGRAM_BOT_TOKEN` — Telegram bot token from BotFather
- `TELEGRAM_CHAT_ID` — single Telegram chat/group ID for notifications
- `TELEGRAM_CHAT_IDS` — optional comma-separated list of chat/group IDs (overrides `TELEGRAM_CHAT_ID`)
- `CRON_SECRET` — strong, random secret required by cron routes. Set it in Vercel's Production environment and redeploy; Vercel sends it as a bearer token. Without it scheduled jobs return 401.
- `HOMEWORK_SIGNUP_SECRET` — existing secret used for signup actions; it does not authorize resends
- `COMPLETE_SECRET_KEY` — secret used to sign completion links (used by `app/api/register-completion/route.ts`)
- `COMPLETION_WEB_APP_URL` — base URL students are redirected to when they click the completion link
- `CLAUDE_API_KEY` (or `ANTHROPIC_API_KEY`) — Claude / Anthropic API key
- `CLAUDE_MODEL` — optional model override (defaults to `claude-sonnet-5-5`). If set to a retired model in Vercel, update it or remove it and redeploy; it overrides the default.
- `CLAUDE_MAX_TOKENS` — optional output token limit (defaults to 12000); increase it if generation reaches the limit. A configured value overrides the default.
- `MAX_TOKENS` — fallback token limit if `CLAUDE_MAX_TOKENS` is not set
- `NEXT_PUBLIC_GA_ID` — optional Google Analytics 4 Measurement ID (e.g. `G-XXXXXXXXXX`)

---

## API routes & usage

Routes expect JSON where applicable and require the credentials described below.

- `POST /api/homework/generate-weekly`
  - Purpose: Generate a week's homework for a `yearLevel` and store it in Supabase.
  - Payload example:
    ```json
    { "yearLevel": "6", "referenceDate": "2026-07-04" }
    ```
  - Headers: `x-cron-secret: <CRON_SECRET>` (route verifies secret)
  - Response: `{ ok: true, count: <rows written> }`

- `GET or POST /api/cron/generate-weekly`
  - Purpose: Generate weekly homework directly for the active signed-up year levels.
  - Efficiency: pre-checks existing `homework_entries` and only calls Claude for missing year/date rows.
  - Usage logging: writes one record per year-level run to `claude_usage_logs`.
  - Optional query example: `?referenceDate=2026-07-04`
  - Headers: `Authorization: Bearer <CRON_SECRET>` (sent automatically by Vercel) or `x-cron-secret: <CRON_SECRET>` for manual calls.
  - Response: `{ ok: true, referenceDate: "YYYY-MM-DD", generatedTotal: <rows written>, results: [...] }`

- `GET or POST /api/cron/send-homework`
  - Purpose: Send today's homework to all eligible students (reads `signups` and `homework_entries`).
  - Payload: optional `{ "date": "2026-07-03" }` to run for a specific date.
  - Headers: `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`.
  - Response: aggregate summary, e.g. `{ ok: true, date: "2026-07-03", count: 12, sent: 12, failed: 0 }`.

-- `POST /api/homework/resend`
  - Purpose: Flag one or more students for a resend (sets `signups.resend = true`) so the processor cron will resend the homework.
  - Payload examples:
    ```json
    { "email": "family@example.com", "date": "2026-07-01", "reason": "bounced" }
    ```
    ```json
    { "emails": ["family@example.com", "other@example.com"], "date": "2026-07-01", "reason": "bounced" }
    ```
    ```json
    { "email": "family@example.com, other@example.com", "date": "2026-07-01", "reason": "bounced" }
    ```
  - Requires an authenticated admin session; public signup keys and cron secrets do not authorize this route.
  - Response: `{ ok: true, count: <n>, emails: [...] }` on success

-- `POST /api/cron/process-resends`
  - Purpose: Process students flagged with `resend = true` in `signups`, perform sends, log results, and clear the flag.
  - Headers: `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`.
  - Resends are sent only when the parent email is verified; unverified requests are cleared and reported as `parent-email-unverified`.
  - Response: `{ ok: true, processed: <n>, results: [...] }`

---

## Example commands

- Run app locally (from project root):
```bash
npm install
npm run dev
```

- TypeScript check:
```bash
npx tsc --noEmit
```

- Trigger weekly generation (manual):
```bash
curl -X POST https://<your-deploy>/api/homework/generate-weekly \
  -H "x-cron-secret: <CRON_SECRET>" \
  -H "Content-Type: application/json" \
  -d '{"yearLevel":"6","referenceDate":"2026-07-04"}'
```

- Trigger daily send (manual):
```bash
curl -X POST https://<your-deploy>/api/cron/send-homework \
  -H "x-cron-secret: <CRON_SECRET>" \
  -H "Content-Type: application/json" \
  -d '{}'   # optional {"date":"YYYY-MM-DD"}
```

- Enqueue and process a resend through the signed-in admin dashboard.

- Process resends (run manually or from cron):
```bash
curl -X POST https://<your-deploy>/api/cron/process-resends -H "x-cron-secret: <CRON_SECRET>"
```

---

## Suggested Vercel cron jobs

The schedules in `vercel.json` invoke `GET /api/cron/generate-weekly` and `GET /api/cron/send-homework`. Set `CRON_SECRET` in Vercel before deploying and check the first job logs for successful responses. A separate scheduler for `POST /api/cron/process-resends` must send the secret itself; Vercel cron jobs invoke GET requests.

Note: The `send-homework` route already checks the day-of-week (Mon/Wed/Fri) and student `days` list before sending.

---

## Testing & safety

- Before deploying school selection, apply `db/migrations/2026-12-19-add-nz-schools.sql` in the intended Supabase project. Then populate or refresh the list with `node --env-file=.env scripts/update-schools.mjs` (Node 20.6 or later); `.env` must contain that project's `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The script replaces the list atomically with current open schools; run it again to refresh the list. Never expose the service-role key to the browser.
- Apply `db/migrations/2026-08-26-add-school-and-parent-email-verification.sql` to add the school and parent email verification columns.
- Parent verification links are single-use and valid for 7 days. Homework sending filters signups to rows with a non-null `parent_email_verified_at`.
- Verification is currently shared across signups using the same normalized parent email: a verified parent email skips verification for later students, and one valid pending link verifies all pending signups for that parent email.

- Run the complete automated test suite from the project root:
  ```bash
  npm test
  ```
- Run only the mocked send-homework tests:
  ```bash
  npx vitest run app/api/cron/send-homework/route.test.ts
  ```
- Run tests in watch mode while developing:
  ```bash
  npm run test:watch
  ```
- The current send-homework tests mock Supabase data access and the email provider, so they do not require Supabase credentials or send real emails.
- Run the opt-in Supabase topic/prompt integration test from PowerShell:
  ```powershell
  $env:RUN_SUPABASE_INTEGRATION_TESTS="true"
  $env:TEST_YEAR_LEVEL="5"
  $env:TEST_REFERENCE_DATE="2026-08-24"
  npm run test:integration
  ```
- The integration test reads recent topics from the configured Supabase project and writes `test-reports/supabase-prompt-report.json` containing the retrieved topics, included and omitted topic values, and the generated prompt. The Claude response is mocked, so it does not send a request to Anthropic. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the environment first.
- Clear the opt-in flag after running it:
  ```powershell
  Remove-Item Env:RUN_SUPABASE_INTEGRATION_TESTS
  ```
- Use a staging mail provider and a test Supabase project for trial runs.
- Before enabling production: test end-to-end with one student and a test inbox.
- For Gmail SMTP, create an app password in your Google account and keep it in `GMAIL_APP_PASSWORD` rather than using your normal Google password.
- Add idempotency if desired (recommended): e.g., check `sent_emails` for a student/date before sending, or add a `sent` flag per student+homework row.

---

## Next recommended work

1. Add idempotency protections to avoid double sends (I can implement this).
2. Add admin UI to view `sent_emails` and to flag resends for students from the teacher UI.
3. Optionally add metrics/alerts for failed sends.

---

If you want, I can now implement idempotency (prevent duplicate sends) or add a small admin UI for resends—tell me which to do next.
