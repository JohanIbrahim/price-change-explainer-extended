# Cost estimate (Scenario 2)

- **Model:** gpt-6-luna (the choice in `evaluation.md`); gpt-4.1-mini for comparison.
- **Run:** 2026-12-08, 3 AI questions per model, one per unseen product (`logs/eval_gpt-6-luna.jsonl`,
  `logs/eval_gpt-4.1-mini.jsonl`).
- **One question:** one "Explain" press for one product. It is one AI call covering every item that changed.

## Prices

The prices come from the OpenAI pricing page, https://developers.openai.com/api/docs/pricing, read on 2026-12-08.

| Model | Input, per 1M tokens | Output, per 1M tokens |
| --- | --- | --- |
| gpt-6-luna | US$0.10 | US$0.50 |
| gpt-4.1-mini | US$0.40 | US$1.60 |

## Tokens and cost per question

The token counts are from the run log.

| Model | Tokens in (avg) | Tokens out (avg) | Cost per question |
| --- | --- | --- | --- |
| gpt-6-luna | 1,982 | 2,558 | 1,982 × 0.10 / 1M + 2,558 × 0.50 / 1M = **US$0.0015** |
| gpt-4.1-mini | 1,983 | 1,370 | 1,983 × 0.40 / 1M + 1,370 × 1.60 / 1M = **US$0.0030** |

**Check against the run log.** The system works out the cost of every call itself and stores it in `ai_calls`
and the log line.
- For gpt-6-luna, the log's costs average **US$0.00148** per question. The table gives US$0.0015: the same, a gap
  of 0 %.
- For gpt-4.1-mini, the log's `costUsd` is too low (US$0.00088), because the evaluation server used gpt-6-luna's
  prices. Recomputed from that log's own token counts at gpt-4.1-mini's price, it is US$0.0030, as in the table.
  In real use, `NUXT_LLM_PRICE_IN_PER_MILLION` and `NUXT_LLM_PRICE_OUT_PER_MILLION` are set to the chosen model's
  prices (`.env.example`).

## A month

Each question is one product. The volume assumes about 10 procurement and item-manager users.

| Volume | gpt-6-luna | gpt-4.1-mini |
| --- | --- | --- |
| 200 questions a month (about 10 a working day: a normal month) | US$0.30 | US$0.60 |
| 1,000 questions a month (price-review season) | US$1.48 | US$2.99 |
| Upper limit: the daily cost cap, US$2.00 × 22 working days | US$44 | US$44 |

**How the limits stop surprises:**
- The cap (`NUXT_AI_DAILY_COST_CAP_USD`, US$2.00) is checked before every call.
- Each person may ask 20 questions an hour (`NUXT_AI_CALLS_PER_USER_PER_HOUR`).
- At gpt-6-luna's cost, the daily cap is reached only after about 1,350 questions in one day.
- Past either limit, users get the answer without AI, at no cost.

**Assumptions:**
- Prices as read on 2026-12-08; no batch or cached-input discount.
- The products have 19–20 items, as in the data.
- The cost is per AI call: a product with no usable reasons costs nothing, because no call is made.

Scenario 1 measured US$0.0017 per question with the same model. Its prompt sends slightly more evidence per question.
