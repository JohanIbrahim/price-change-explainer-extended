# Data protection (PR-17)

The system holds a little personal data about the company's staff and the suppliers' staff who use it. This page
says what is kept, why, for how long, and how the Personal Data Protection Act 2010 (PDPA, Malaysia) is met.
It is a student project's notes, not legal advice. **The company's data protection officer should review it before
real use.**

## What is kept about people, and why

| Data | About whom | Why it is needed | Where |
| --- | --- | --- | --- |
| User name, display name, role | Every user | To sign in, and to show who submitted or approved a price | `users` |
| Work email (optional) | Any user | Only for notifications. It can stay empty, because notifications also show on the page | `users` |
| Supplier code | Supplier users | To show a supplier only its own items (PR-6) | `users` |
| Password hash (bcrypt) | Every user | To sign in. The password itself is never stored or logged | `users` |
| Session (a hash of the cookie) | Signed-in users | To keep a person signed in | `sessions` |
| Who did what, and when | Every user | The audit trail of prices and accounts (PR-4) | `audit_log` |
| A price change and its reason | Supplier users | The approval and the re-costing | `submissions` |
| AI calls: user, product, tokens, cost | Procurement users | The per-person hourly limit and the daily cost cap (PR-12) | `ai_calls` |

**Not kept:**
- supplier phone numbers, addresses or contact persons. The importer reads only codes, names, currencies and
  prices from the legacy files;
- IP addresses (they are used for the moment only, for rate limits, and never stored);
- national ID numbers or any sensitive personal data.

The **logs** hold the user name, path and status of each request. They never hold passwords, the AI key, cookies
or supplier remark text.

## How long it is kept

| Data | Kept for | How it is removed |
| --- | --- | --- |
| Sessions | 8 hours | Deleted automatically (`server/utils/housekeeping.ts`, at start and every 6 hours) |
| Notifications (outbox) | 12 months | Deleted automatically, same job |
| AI call records | 400 days (a year of cost evidence, plus a month to check the last bill) | Deleted automatically, same job |
| Accounts | While the person works with the company. When they leave, the account is disabled at once. | Name and email are erased with `scripts/erase-user.mjs` (runbook section 4) within 30 days of leaving, or when the person asks |
| Submissions, decisions, audit trail | 7 years, like the company's other accounting records (Companies Act 2016, s. 245; to be confirmed by the company) | They keep only the user name, never the email. The audit trail cannot be changed by the app |
| Backups | 30 days | Old backup files are deleted by the operator (runbook section 6) |
| Container and launcher logs | 30 days | Docker log rotation or the server's own log policy |

`tests/unit/accounts.test.ts` checks the erase script: name and email go, the user name stays on the record, and
the email is nowhere in the audit trail. The person can never sign in again.

## The PDPA principles

| Principle (PDPA s. 5–12) | How this system meets it |
| --- | --- |
| **General**: process personal data only for a lawful purpose and only what is needed | Only the fields in the first table are kept, each for a stated purpose. The email is optional. |
| **Notice and choice**: tell people what is collected and why | The company gives supplier users a short notice with their account, based on this page. Proposed text: "We keep your name, optional work email and the price changes you submit, to approve prices and keep an audit trail for 7 years." |
| **Disclosure**: do not share it for other purposes | Data is not shared, except the AI call below. A supplier sees only its own items and submissions. Procurement sees reasons, but not supplier staff details. |
| **Security**: protect it | See the next list. |
| **Retention**: do not keep it longer than needed | See "How long it is kept". The removal is automatic where possible. |
| **Data integrity**: keep it accurate | Users see their own submissions on their history page. An admin corrects names and emails on request. |
| **Access**: people may see and correct their data | A request goes to the administrator, who exports that user's rows (accounts, submissions) and corrects them. |

**Security in practice:**
- passwords are hashed with bcrypt;
- cookies are httpOnly and sameSite=strict, and secure over HTTPS;
- the server checks roles and ownership on every route;
- 5 wrong passwords lock the account;
- the audit trail can only be added to;
- the database file is in a Docker volume or the user's own folder;
- backups are checked for integrity.

**Data sent to the AI service (outside Malaysia, PDPA s. 129).**
- To explain a price change, the system sends the item names, numbers, and approved supplier reasons and legacy
  remarks of up to 200 characters each.
- It sends **no** user names, emails or supplier staff details.
- Supplier reasons are business text. Suppliers are told, in the submission form's help text and the notice above,
  not to put personal details in a reason.
- The provider's data terms apply. The company should choose a provider and plan that do not train on API data, and
  record this transfer in its PDPA register.

**PDPA (Amendment) Act 2024.**
- The company must notify the Commissioner of a personal data breach, and name a data protection officer.
- If a breach is suspected:
  1. Rotate the secrets (runbook section 7).
  2. Keep the logs and the audit trail.
  3. Tell the company's data protection officer the same day.

## Open points (for the company)

- Confirm the 7-year period with finance.
- Issue the supplier notice.
- Record the AI transfer in the company's register.
- Decide who answers access requests.
