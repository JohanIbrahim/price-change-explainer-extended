# Demo script (video, up to 3 minutes)

The grading asks for:
- the prototype working from input to answer;
- **one hard case**;
- a video that plays inside the README.

Record at 1280×720, browser zoom 100 %. Use **screen recording only, no webcam**, and say what you do while you do
it. Keep it under 10 MB (GITHUB_GUIDE.md).

## Before you record (not filmed)

1. Start the system on the **real** legacy folders with the AI key, from a clean database:
   `npm run build`, then start with `npm start`, or use the installed copy with the two real folders.
2. Create the accounts:

   | Account | Role |
   | --- | --- |
   | `sup_maju` | Supplier of an item in product 200002 (100001 if it supplies one) |
   | `mgr_aina` | Item manager |
   | `proc_lee` | Procurement |

   Note their passwords privately. Never show them on screen.
3. Open three browser windows, one per user, signed in. Use a private window for each, so the cookies stay apart.
4. Close notifications, and set the clock to show the date (the effective date matters).

## Script

| Time | Screen | Say |
| --- | --- | --- |
| 0:00–0:15 | README top: the diagram | "Scenario 2: suppliers submit prices with a reason, the item manager approves, and procurement sees why a product costs more. Numbers come from code; the AI only words the reasons." |
| 0:15–0:45 | **Supplier** window, `/supplier` | "The supplier sees only its own items." Pick an item of product 200002 (before recording, check which supplier supplies one of its items and use that supplier). Type a price about 10 % higher, start date today, reason "Steel coil price up 12% since October". **Submit.** "Required reason; the server checks the item is theirs." |
| 0:45–1:00 | Same form, **hard case 1**: the same item, a 60 % higher price, start date **tomorrow** (one pending price per item and date), reason "Price adjustment." | "A big change with a vague reason is accepted but flagged." Show the history page: two pending. |
| 1:00–1:30 | **Item manager** window, `/manager` | "Flagged first: a 60 % change, and the reason quality says *vague*." **Reject** it with the note "Please give the real reason". Then **approve** the steel one. "Every decision goes to the audit trail." |
| 1:30–2:20 | **Procurement** window, `/procurement`, product 200002 | "Last year 67.05, SAP now 71.87 (+7.2 %), and the new cost with the approved price: each item's signed share adds up exactly." Point at the steel item: "it uses the approved price, with its submission number." Press **Explain** and wait about 20 s, while the counter runs. Read one item's explanation and click its source. "Every source and quote is checked in code. Vague remarks are shown as doubts, not reasons." |
| 2:20–2:40 | **Hard case 2:** point at an "unexplained" item | "Here no supplier gave a usable reason, so the system says so instead of guessing." |
| 2:40–2:55 | Item manager: `/manager/export` | Press **Export for SAP** and open the CSV. "SAP format, each approved price exported once. Someone keys it into SAP; we never write to SAP." |
| 2:55–3:00 | Admin: **Audit trail** | "Who did what, and it cannot be changed." End. |

## Fallback if the AI is slow on the day

Say "the AI did not answer in time, so this is the answer without AI: the same numbers and the reasons as written".
It is a feature: show it, and don't retry on camera.

## After recording

1. Check that nothing secret is visible: no key, no passwords, no `.env`.
2. Upload the video as described in GITHUB_GUIDE.md and embed it under **Demo video** in the README.
3. Replace the PENDING line there.

## How the video in `demo_videos/` was made

The recorded video follows this script. It was recorded by a browser script on the installed program, with the real
legacy files (Scenario 1) or the sample data (Scenario 2) and the real AI key: the pointer moves to each button, the
inputs are typed letter by letter, and subtitles say what happens. In the live demo you do the same steps yourself.
