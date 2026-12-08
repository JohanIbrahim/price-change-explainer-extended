# Capacity (PR-15)

**Requirement:** 20 users at once; pages (not the AI answer) answer in under 1 second at the 95th percentile; the AI
answer shows progress and finishes in 30 seconds or falls back.

## Measurement, 2026-12-08

- **Server:** the production build (`node .output/server/index.mjs`), Node.js 26, on a Windows 11 laptop. SQLite
  held the real legacy import (12 products, 506 SAP prices) and no AI key.
- **Tool:** `scripts/loadtest.mjs`. It creates 20 test accounts on a test server: 10 procurement, 5 item managers and
  5 suppliers. Each user signs in once, then keeps opening its own pages for 60 seconds: the page itself (server-side
  rendered) and the API calls behind it.

```
LOAD_BASE=http://127.0.0.1:3613 LOAD_ADMIN=... LOAD_ADMIN_PASSWORD=... LOAD_SECONDS=60 node scripts/loadtest.mjs
```

| Run | Think time per page | Requests | Errors | p50 | **p95** | max |
| --- | --- | --- | --- | --- | --- | --- |
| Realistic (fast people) | 1–3 s | 1,617 | 0 | 4 ms | **15 ms** | 143 ms |
| Stress (scripts, not people) | 0.2–0.5 s | 8,616 | 4,566 x 429 | 3 ms | **19 ms** | 332 ms |

p95 per page in the realistic run: procurement page 23 ms, product costing API 7 ms, item manager page 15 ms,
supplier page 15 ms, every other API call 6–7 ms.

The stress run sent about 500 requests a minute per user. The per-person API limit (300 a minute,
`NUXT_API_RATE_PER_MINUTE`) refused the extra requests with 429. The answers that did go through stayed at p95
19 ms, so the server itself had plenty of capacity left.

## Problems the load test found, and fixed

1. **Rate limits counted per address.** In an office, 20 people behind one router share one address, so the first
   run got 429s from the 10th sign-in onwards. Now:
   - the API limit counts per signed-in person;
   - the sign-in limit counts per address *and* user name (10 a minute), with a ceiling of 60 a minute per address;
   - an account still locks after 5 wrong passwords.
   `tests/unit/accounts.test.ts` covers both cases.
2. Sign-in itself takes about 0.25–0.5 s, because bcrypt (cost 12) is slow on purpose. It happens once per session,
   so it is not counted as a page.

## The AI answer

- All attempts share one time budget: `NUXT_LLM_TIMEOUT_MS`, 28 s by default. After that the page shows the answer
  without AI. This is tested with a stand-in AI service that answers too slowly (`tests/unit/ai.test.ts`): the
  fallback came back in under 5 s with a 3 s budget.
- While waiting, the page counts the seconds ("Asking the AI… 12 s (at most about 30 s …)") in a live region that
  screen readers announce.
- A real call with gpt-6-luna on product 200002 took 19.9 s.
- AI calls do not hold up other users. They are network waits, not CPU work. Each person may make
  `NUXT_AI_CALLS_PER_USER_PER_HOUR` calls an hour (default 20), within the daily cost cap.

## How far this goes

One Node.js process and SQLite (WAL mode) easily serve one company's procurement team. SQLite allows one writer at a
time. Writes here are only sign-ins, submissions and decisions, each taking milliseconds, so that is not a limit at
this size. Beyond a few hundred active users, the runbook's next step is PostgreSQL and more than one app container.
