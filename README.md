# Price Change Explainer Extended

Suppliers submit new prices with a reason. The item manager approves them. Procurement sees what each product
costs now, why it costs more than last year, and which supplier reason explains each change. SAP gets an export file
with the approved prices.

**SHRDC Capstone 1, Scenario 2.**
- **Stack:** Nuxt 4 (Node.js) and SQLite.
- **Licence:** MIT.

## Which scenario fits you?
This is **Scenario 2**: a new supplier price submission system that the company has to roll out and adopt.
If your company is **not ready to roll out and adopt a new system** and needs a workaround on its existing files,
go to [Price change explainer](https://github.com/JohanIbrahim/price-change-explainer) (Scenario 1).


## Demo video

https://github.com/user-attachments/assets/94b6cdd9-20e8-4df0-a6a9-55a123eb78bf

![Architecture and data flow](docs/architecture.png)

## The problem

**Who is affected:**
- **Procurement** is asked "why did this product cost more than last year?"
- **Item managers** receive supplier price changes by e-mail and keep them in Excel price lists.
- **Suppliers** must explain their prices again and again.

**What is slow today:**
- The answer needs SAP's costed BOM, last year's BOM workbook and up to 20 supplier price lists, compared item by
  item, by hand: about an hour per product (see "Time saved").
- The reasons are scattered remarks, many of them blank or vague.
- Price changes reach SAP without a recorded reason or approval.

**What "fast" means here:**
- The cost comparison is on screen in under a second.
- The reasons, each traced to its supplier, submission date or price-list row, come in under 30 seconds.
- Every approved price has a required reason and an approval in the audit trail.
- Nothing changes in SAP or the legacy files: the system reads their exports and hands SAP an export file.

## Who uses it

| Role | Does |
| --- | --- |
| **Supplier** | Signs in and sees only its own items. Submits a new price with its start date and a required reason, and follows its submissions on the history page |
| **Item manager** | Approves or rejects submissions. Flagged ones (a change of more than 30 % up or down) come first, and each shows its reason's quality (ok, vague, blank, suspicious). Exports the approved prices for SAP |
| **Procurement** | Picks a product and sees its cost now, in SAP and last year, with each item's signed share of the change. Presses **Explain** for the reasons in plain words |
| **Administrator** | Manages accounts, runs the legacy import, reads the audit trail, and changes the settings |

![The supplier's price form (sample data, demo account)](docs/images/supplier-page.png)

The look follows SAP Fiori Horizon colours (blue actions, white cards on a light grey page), the same as Scenario 1,
so it feels familiar next to SAP. It uses no SAP fonts, logos or other SAP material. Every page has the same header
(menu for the role, role tag, the signed-in person) and a status bar (version, role, whether the AI is set up).

## Install and use (Windows)

1. **Download** `PriceChangeExplainerExtended-Setup-<version>.exe` from the
   [Releases page](https://github.com/JohanIbrahim/price-change-explainer-extended/releases).
   **PENDING: the first Release is created when the `v1.0.0` tag is pushed.**
2. **Run it** and follow the screens. Windows may say "Windows protected your PC", because the installer is not
   code-signed: click **More info**, then **Run anyway**. It installs for your Windows user only; no administrator
   rights are needed.
3. **Open** **Price Change Explainer Extended** from the Start menu or the desktop. A small black window starts the system and
   opens your browser. **Keep the window open; closing it stops the system.**
4. **First time only**, the setup page appears:

   ![First-run setup](docs/images/first-run-setup.png)

   1. Paste your AI service key and press **Test key**.
   2. Select the folder with the SAP export files and the folder with the company's Excel files, or tick
      **Use sample data**.
   3. Create the first administrator, with your own password.
   4. Press **Save and start**.

5. **Use it:**
   1. Sign in as the administrator and create the other accounts (**Accounts**).
   2. A supplier submits a price.
   3. The item manager approves it.
   4. Procurement opens **Procurement**, chooses a product, and presses **Explain**.

**Your AI key and its cost.**
- The key is yours, and the AI service charges your account: about **US$0.0015 per question** with gpt-6-luna
  (`submission/cost_estimate.md`).
- A daily cap (US$2.00 by default) and a per-person limit of 20 questions an hour stop surprises.
- Without a key, or when the AI is down, you still get the full costing and the reasons as written: the "answer
  without AI".

**Where your data lives:** `%APPDATA%\PriceChangeExplainerExtended`.
- `pcx.sqlite` holds accounts, submissions and the audit trail.
- `settings.json` holds the AI key and the folders.
- Nothing is sent anywhere except the AI question (see "Data protection").
- The legacy files are only read, never changed.

**Uninstall:** Windows Settings, then Apps, then Price Change Explainer Extended. It asks **"Also remove my data?"**;
the default is **No**, so a later reinstall keeps everything.

### Try it with the sample data

The sample has 3 fictional products, cut from the course's legacy data by `sample_data/make-sample.mjs`:

| Product | Last year (FY2025) | SAP now (CS03, 01.12.2026) | Change |
| --- | --- | --- | --- |
| 200005 BLENDER 1.5L | 59.2945 | 62.8377 | +3.5432 (+5.98 %) |
| 200008 HAIR DRYER 1800W | 58.2076 | 61.6115 | +3.4039 (+5.85 %) |
| 200012 SLOW COOKER 3.5L | 66.2678 | 71.3584 | +5.0906 (+7.68 %) |

**First question to ask:** "Why does the SLOW COOKER 3.5L (200012) cost 7.68 % more than last year?" Open
**Procurement**, choose 200012, read the item table, then press **Explain**.

**Test accounts (sample data only).** Tick **Also create 3 demo accounts** in the setup, or set
`NUXT_DEMO_ACCOUNTS=true` (developers and Docker). All three use the password `Demo-only-pass-2026`:

| User | Role |
| --- | --- |
| `demo_supplier` | Supplier 100001 (MAJU TRADING SDN BHD) |
| `demo_manager` | Item manager |
| `demo_procurement` | Procurement |

These accounts are refused unless the database holds only the 3 sample products. A real installation never has
default accounts.

### Troubleshooting

| Problem | What to do |
| --- | --- |
| The page does not open | Look at the black window: it prints the address (`http://127.0.0.1:<port>`). Open that address yourself. If the window closed at once, run the shortcut again and read the message |
| "Port in use" | Nothing to do: the system picks a free port when 3000 is busy and prints it |
| "The AI service rejected this key" | Check the key at your provider (copied in full, not revoked, credit left). An administrator can enter a new key under **Settings** |
| A folder is not accepted | Choose the folder that directly holds `SAP_EXPORT_BOM.csv` and the other export files, and the folder that holds `price_lists` and `Old Product Bom`. The page says what it found |
| A locked account | 5 wrong passwords lock it for 15 minutes; an administrator can unlock it under **Accounts** |

## Run it as a server (Docker)

The production deployment (PR-1) needs **Node.js 22.13+** to build from source, or only **Docker**:

```powershell
Copy-Item .env.example .env   # fill in NUXT_ADMIN_USERNAME, NUXT_ADMIN_PASSWORD, NUXT_LLM_API_KEY and the legacy folders
docker compose up -d --build
```

The production start command inside the image is `node .output/server/index.mjs`. The health check is
`GET /api/health`.
- Operating it: `docs/runbook.md` (backup, restore, secrets, logs).
- Developing it: `DEVELOPING.md`.
- How it fits together: `ARCHITECTURE.md`.

## What is built, what is simulated, what is only designed

| | |
| --- | --- |
| **Built and tested** | Everything a user can see:<br>- the supplier, approval, procurement, admin, audit and setup pages;<br>- the legacy import with the baseline check (our costing reproduces SAP's CS03 for all 12 real products);<br>- effective-date pricing;<br>- the SAP export file;<br>- the AI explanation with its checks and the answer without AI;<br>- roles and ownership on every route;<br>- the audit trail;<br>- backup and restore;<br>- the Docker image;<br>- CI;<br>- the launcher and the installer scripts.<br>31 automated tests plus an end-to-end browser test. |
| **Simulated** | **E-mail:** notifications show on the user's page (an outbox table); nothing is e-mailed.<br>**Writing to SAP:** the export file stands in for it; someone keys it in.<br>**HTTPS:** documented as a reverse proxy in the runbook; the secure cookie flag is a setting.<br>**Single sign-on** and **cloud hosting**: not built. |
| **Only designed** | Users changing their own password: an admin sets it, see the runbook.<br>A PostgreSQL option for many hundreds of users.<br>Reading the price straight from SAP instead of from the next export. |

## Assumptions

- **Costing:** the SAP cost of an item is the simple average of all its supplier prices valid on the costing date,
  each converted with the latest exchange rate on or before that date, then rounded like SAP. This rule was found
  in the data and checked line by line against CS03: it is exact for all 12 products.
- **How an approved price counts:** it replaces that supplier's SAP price for the item from its start date, on
  calendar days in Malaysia time. The other suppliers' prices for the item still count in the average.
- **Supplier remarks:** 2026 remarks in the price lists explain this year's changes. The 2027 quotes are
  forward-looking and are shown, but never used as a reason for today's cost.
- **Flagging:** a change of more than 30 % up or down (a setting) is flagged for a closer look, and a vague reason is
  labelled. Neither is refused: the item manager decides.

## Risks, and when not to trust the answer

- **The numbers are code, not AI.** If the baseline check fails for a product (the page says so), its numbers are
  SAP's only. Approved prices are not applied to it until someone finds out why.
- **The AI only words reasons that someone wrote.** "Unexplained" means no usable reason exists, not that there is
  no reason. A supplier can write a true-sounding but wrong reason: the reason is the supplier's claim, and the
  item manager approves the price, not the truth of the claim.
- **Don't trust these answers without a check:**
  - one that rests on a vague remark (shown as a doubt);
  - one whose cited source is a submission still waiting to start;
  - any answer for a product with import flags.

  Open the source (file, sheet and row, or the submission number) before passing it on.
- **Suppliers who do not use the page** still only exist in SAP and the Excel lists. Their changes show up after the
  next import, with the price-list remark as the reason.
- **Prompt injection:** supplier text is treated as data and checked, and suspicious text is never sent. A
  determined writer could still bias the wording, but not the numbers or the cited sources (they are validated).

## Time saved

One question: "why did product 200012 cost 7.68 % more than last year?" The product has 20 items; 18 changed price
since last year.

**Before:** the item manager and buyer work from SAP and the Excel files by hand.

| Step | Before (minutes, estimated) | After (minutes) |
| --- | --- | --- |
| Find the product's SAP costing and last year's BOM workbook | 5 | 0.1 (choose it in the list; the page shows it in 0.1–0.8 s, **measured**) |
| Line up 20 items, work out each change and its share | 15 | 0 (on screen with the product) |
| For each of the 18 changed items, find the supplier's reason (about 1.5 min each) | 27 | 0.3 (press **Explain**: 15.5 and 19.3 s with the real AI on the installed copy, **measured**) |
| Check which price and exchange rate applied on the date | 10 | 0 (shown with each price) |
| Read the answer, check the doubts, write the reply | 10 | 5 (**estimate**: reading and writing are a person's time) |
| **Per question** | **67** | **about 5.5** |
| Item manager, per supplier price change: read the e-mail, compare with the last price, update the Excel list | 10 | about 1 (open the queue, read the reason and flag, approve: the server answers in 1.3 s, **measured**; reading is an **estimate**) |

**Saving per question: about 61.5 minutes, 92 %.** **Per price change: about 9 minutes, 90 %.**

**How it was measured (2026-12-08):** the installed program with the sample data and the real AI key, driven by a
browser script that types and clicks like the supplier, the item manager and procurement, and logs each step:
submitting a price 1.3 s, approving 1.3 s, opening the product 0.1–0.8 s, the AI answer 15.5 and 19.3 s. The
server's own times are in `docs/capacity.md` (p95 15 ms with 20 users).

**Not measured:** the "before" minutes are my estimate of the manual steps, and the reading and writing time after
is an estimate too. A stopwatch rehearsal by a real buyer and item manager would make both firmer.

**Assumptions:**
- one product of about 20 items, as in the data;
- one person who knows where the files are.

## Data protection

- **What is kept:** user names, display names, an optional work email, and who did what. No phone numbers,
  addresses or ID numbers. How long each is kept is in `docs/data_protection.md`.
- **What goes to the AI service:** only item codes and names, numbers and the reason text, up to 200 characters per
  reason. Never names, emails or the key.
- **Erasing:** a person's details are erased with `scripts/erase-user.mjs` when they leave.

## Improvement plan

**The main risk is that suppliers will not use it.** The system works, but today suppliers e-mail an Excel file and
they are used to that. Some will log in, some will not, and some will never do so. If only a few suppliers use the
page, the company has two ways of working at the same time. So I would not roll it out to everyone at once. I would
start small, learn what stops suppliers from using it, and fix that first.

The second thing that must be clear before going live is **who keeps SAP in step**. The system never writes into SAP;
it produces an export file. In my view the **SAP key user** should key that file into SAP **within 2 working days**
of the approval. The next legacy import's baseline check then shows whether SAP and the system still agree.

**What I would do, in this order** (effort is my estimate for one developer):

| # | Change | Why | Effort | Cost | Who has to change |
| --- | --- | --- | --- | --- | --- |
| 1 | **Pilot with 3–5 suppliers** for one month, with a 30-minute training and a one-page guide | Adoption is the main risk. The pilot shows whether suppliers will use it, and why not | 1 week (guide, training, support) | staff time | item managers train; pilot suppliers use the page |
| 2 | **Agree the SAP rule:** the SAP key user keys in the approved prices within 2 working days | Prices must not drift apart between SAP and the system | 1 day of process work | none | the SAP key user and the item manager |
| 3 | **Bulk upload** of a price list (Excel), each row still needing a reason | Suppliers with 50 items will not type 50 forms; this is the most likely reason for them to refuse | 1 week | none | suppliers with many items |
| 4 | **Real e-mail** for notifications (the outbox table is already there) | Nobody watches the page all day | 2 days | a mail service, about US$0–15 a month | IT provides the mail account |
| 5 | **A deputy approver** and a reminder after 2 days in the queue | Approvals must not stop when the item manager is away | 2 days | none | management names the deputy |
| 6 | **Users change and reset their own password** | Today an administrator sets passwords (`docs/runbook.md`), which does not scale to many suppliers | 3 days | none | nobody |
| 7 | **Company server with HTTPS** (Docker image as built, reverse proxy, nightly backup as in the runbook) | Needed before suppliers outside the office can use it | 1 week with IT | server about US$10–20 a month | IT |

**Why this order:** steps 1 and 2 are about people and process, and they decide whether the system is worth rolling out
at all, so they come first. Steps 3–5 remove the reasons suppliers and managers would give for not using it. Steps 6–7
are needed for a full roll-out, but not for a small pilot.

**What happens to suppliers who never log in:** the item manager keeps handling their e-mailed prices the old way. Those
prices reach the system with the next legacy import, with the price-list remark as the reason. The pilot shows how many
such suppliers there are.

**Risks:**
- Suppliers do not adopt it. The pilot tells us before a full roll-out, and Scenario 1 keeps working in the meantime.
- A true-sounding but wrong reason gets approved. The reason is the supplier's claim; large changes are flagged, and the
  audit trail shows who approved what.
- The approved price is not keyed into SAP in time. The baseline check after each import shows the difference.

## Evidence

| What | Where |
| --- | --- |
| Evaluation (two models, unseen products) | `submission/evaluation.md` |
| Cost estimate | `submission/cost_estimate.md` |
| AI run log, without keys or personal data | `logs/` |
| Capacity, 20 users (PR-15) | `docs/capacity.md` |
| Backup and restore (PR-5) | `docs/backup_restore_test.md` |
| Runbook (PR-16) | `docs/runbook.md` |
| Data protection (PR-17) | `docs/data_protection.md` |
| Installer test | `docs/installer_test.md` |
| Progress checklist | `PROGRESS.md` |
