# TikTok Ads Budget Manager

A Google Apps Script tool that reviews every active TikTok Ads campaign across several markets each morning and suggests daily budget changes based on ROAS, with guardrails so no single run can swing spend too far. A person reviews the suggestions in Google Sheets, ticks the ones to apply, and every change is written to a Changes Log.

> **About this repo:** this is a sanitized demo of a budget tool I built and use at work. The logic and structure follow the real tool; all account IDs, campaign names and numbers here are synthetic, and nothing in it comes from a real ad account.

![Suggestions tab on the sample data, with increases and decreases ticked for approval](docs/suggestions-tab.png)

*The Suggestions tab on the synthetic sample data, after ticking the changes to approve.*

## The problem

Managing daily budgets by hand across many campaigns and markets is slow and inconsistent. Winners get scaled late, losers keep spending, and big manual jumps reset TikTok's learning phase. I wanted a repeatable rule set that does the boring analysis, keeps changes small and explainable, and leaves the final call with a person.

## How it works

```
TikTok Marketing API v1.3            Google Sheets
┌──────────────────────┐   pull    ┌──────────────────────────┐
│ /campaign/get/       │ ───────▶  │ Suggestions tab          │
│ /report/integrated/  │           │  (tick Approve per row)  │
└──────────────────────┘           └────────────┬─────────────┘
          ▲                                     │ apply
          │ /campaign/update/                   ▼
          │ /campaign/status/update/   ┌──────────────────────────┐
          └─────────────────────────── │ Changes Log tab          │
                                       │  (who, what, why, result)│
                                       └──────────────────────────┘
```

1. **Pull:** for each market, fetch active daily-budget campaigns and their last 7 days of spend, conversions and ROAS.
2. **Suggest:** `BudgetEngine.gs` applies the rules below and writes one row per campaign, sorted so pauses and cuts come first.
3. **Review and apply:** tick **Approve** on the rows you agree with and run *Apply approved changes*. Each change, its reason and the API result go to the **Changes Log**. `DRY_RUN` is on by default, so nothing is changed until you switch it off.

### Budget rules

Rules are checked in this order. All thresholds live in [`src/Config.gs`](src/Config.gs).

| Rule | Default | What it does |
| --- | --- | --- |
| Learning | < 3 days active | Leave new campaigns alone so the algorithm can learn |
| Pause: no conversions | spend ≥ 3 × target CPA, 0 conversions | Suggest pausing |
| Pause: very low ROAS | ROAS < 30% of target | Suggest pausing |
| Not enough data | spend < 50 in the window | Hold |
| Scale up | ROAS ≥ 115% of target | Increase, step size grows with the gap, **capped at +20%** |
| Pacing check | spend < 80% of budget | Hold instead of scaling, because extra budget would not be spent |
| Scale down | ROAS < 90% of target | Decrease, **capped at −20%**, never below the **$20 floor** |
| Otherwise | | Hold |

Why these guardrails: a ±20% cap keeps changes small enough not to restart learning, the floor keeps every campaign above the minimum TikTok needs to deliver, and the pacing check stops the tool from "rewarding" a campaign with budget it cannot spend.

## Sample output

Running the engine on the synthetic data in [`sample-data/`](sample-data/campaign_performance_7d.csv) (`npm run demo`):

| Campaign | Action | Budget | Change | ROAS | Pacing | Reason |
| --- | --- | --- | --- | --- | --- | --- |
| SG_Prospecting_Android_Video_EN | INCREASE | 150 → 180 | +20% | 4.5 / 3 | 97% | ROAS 4.5 vs target 3 (150%), pacing 97% |
| SG_Retargeting_iOS_Video_EN | INCREASE | 80 → 86.67 | +8% | 3.5 / 3 | 98% | ROAS 3.5 vs target 3 (117%), pacing 98% |
| SG_Prospecting_iOS_Static_EN | HOLD | 120 → 120 | 0% | 4.2 / 3 | 71% | ROAS strong (4.2) but only 71% of budget used, so more budget would not be spent |
| SG_Broad_Android_Video_EN | DECREASE | 60 → 51 | -15% | 2.1 / 3 | 98% | ROAS 2.1 vs target 3 (70%) |
| SG_Interest_Android_Video_EN | PAUSE | 50 → 50 | 0% | 0 / 3 | 94% | Spent 330 with 0 conversions (limit 75) |
| MY_Prospecting_Android_Video_MS | HOLD | 200 → 200 | 0% | 2.6 / 2.5 | 99% | ROAS 2.6 within range of target 2.5 |
| MY_Retargeting_Android_Dynamic_MS | INCREASE | 40 → 48 | +20% | 4 / 2.5 | 98% | ROAS 4 vs target 2.5 (160%), pacing 98% |
| MY_Prospecting_iOS_Video_EN | DECREASE | 22 → 20 | -9% | 1 / 2.5 | 97% | ROAS 1 vs target 2.5 (40%) (floored) |
| MY_Lookalike_Android_Video_MS | PAUSE | 30 → 30 | 0% | 0.5 / 2.5 | 98% | ROAS 0.5 is below 30% of target 2.5 |
| MY_NewCreative_Android_Video_MS | LEARNING | 50 → 50 | 0% | 1.78 / 2.5 | 26% | Active 2d (< 3d), still learning |
| VN_Prospecting_Android_Video_VI | INCREASE | 100 → 120 | +20% | 2.9 / 2 | 99% | ROAS 2.9 vs target 2 (145%), pacing 99% |
| VN_Retargeting_iOS_Video_VI | DECREASE | 35 → 31.5 | -10% | 1.6 / 2 | 97% | ROAS 1.6 vs target 2 (80%) |
| VN_Interest_iOS_Static_VI | HOLD | 20 → 20 | 0% | 1.75 / 2 | 29% | Spend 40 below decision threshold 50 |
| VN_Broad_Android_Video_VI | HOLD | 20 → 20 | 0% | 1.5 / 2 | 99% | Below target but already at the 20 floor |

## Project structure

```
src/
  Config.gs        markets, targets, rule thresholds (no secrets)
  BudgetEngine.gs  pure decision logic, runs in Apps Script and Node
  TikTokApi.gs     TikTok Marketing API v1.3 calls
  Sheets.gs        Suggestions tab, apply step, Changes Log
  Menu.gs          custom menu and optional daily trigger
local/
  run-demo.js      runs the engine on the sample CSV
  engine.test.js   unit tests for every rule
sample-data/       synthetic 7-day campaign data
```

## Run it

### Try the logic locally (no TikTok account needed)

Requires Node 18+. No dependencies to install.

```bash
npm run demo     # suggestions for the sample CSV
npm test         # unit tests for the rules
```

### Use it in Google Sheets

1. Create a Google Sheet, then open **Extensions → Apps Script**.
2. Copy the files from `src/` into the editor (or push them with [clasp](https://github.com/google/clasp): `clasp create --type sheets`, then `clasp push`).
3. In **Project Settings → Script Properties**, add:
   - `TIKTOK_ACCESS_TOKEN`: a long-lived token from your TikTok for Business developer app
   - `ADVERTISER_ID_SG`, `ADVERTISER_ID_MY`, `ADVERTISER_ID_VN` (or whatever markets you define in `Config.gs`)
4. Set your target ROAS and CPA per market in `Config.gs`, and check the metric names in `CONFIG.METRICS` against your optimization event.
5. Reload the sheet and use the **Budget Manager** menu. Keep `DRY_RUN: true` until the suggestions look right.

## Design notes

- **Secrets stay out of code and sheets.** Tokens and advertiser IDs are Script Properties.
- **Humans approve, scripts execute.** The daily trigger only refreshes suggestions; applying is always a reviewed step, and every change is logged with who ran it and why.
- **The engine is pure.** `BudgetEngine.gs` has no Apps Script calls, so the rules are unit-tested in Node and the same file runs unchanged in Apps Script.

## Possible next steps

- Ad group level budgets for non-CBO campaigns
- Lark or Slack alert when a pause is suggested
- Per-market lookback windows and day-of-week adjustment

## License

MIT
