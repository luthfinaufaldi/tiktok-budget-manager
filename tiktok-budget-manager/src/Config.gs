/**
 * Config.gs
 * All tunable settings live here. Nothing secret is stored in code:
 * the access token and advertiser IDs are read from Script Properties
 * (Project Settings > Script Properties in the Apps Script editor).
 */

var CONFIG = {
  // TikTok Marketing API
  API_BASE_URL: 'https://business-api.tiktok.com/open_api/v1.3',
  ACCESS_TOKEN_PROPERTY: 'TIKTOK_ACCESS_TOKEN',

  // Markets you manage. Each market points to a Script Property that holds
  // its advertiser ID, so IDs never live in the code or the sheet.
  MARKETS: {
    SG: { advertiserIdProperty: 'ADVERTISER_ID_SG', currency: 'USD', targetRoas: 3.0, targetCpa: 25 },
    MY: { advertiserIdProperty: 'ADVERTISER_ID_MY', currency: 'USD', targetRoas: 2.5, targetCpa: 18 },
    VN: { advertiserIdProperty: 'ADVERTISER_ID_VN', currency: 'USD', targetRoas: 2.0, targetCpa: 12 }
  },

  // How many days of performance the suggestion looks back over.
  LOOKBACK_DAYS: 7,

  // Report metric names. Check these against the metrics available for your
  // optimization event (e.g. purchase vs. registration) before going live.
  // Revenue is derived as spend × ROAS.
  METRICS: {
    spend: 'spend',
    conversions: 'complete_payment',
    roas: 'complete_payment_roas'
  },

  // Budget rules (see BudgetEngine.gs for how they are applied).
  RULES: {
    maxChangePct: 0.20,        // never move a budget more than ±20% in one run
    minDailyBudget: 20,        // never suggest a daily budget below this floor
    scaleUpRoasRatio: 1.15,    // ROAS ≥ 115% of target → candidate to scale
    scaleDownRoasRatio: 0.90,  // ROAS < 90% of target → candidate to cut
    minSpendForDecision: 50,   // below this lookback spend, hold (not enough data)
    minDaysActive: 3,          // campaigns younger than this are left in learning
    minPacingToScale: 0.80,    // only scale if spend used ≥ 80% of budget (budget is the constraint)
    pauseZeroConvSpendMultiple: 3, // pause if spend ≥ 3 × target CPA with zero conversions
    pauseRoasRatio: 0.30       // pause if ROAS < 30% of target after enough spend
  },

  // Sheet tab names
  SHEETS: {
    suggestions: 'Suggestions',
    changesLog: 'Changes Log'
  },

  // When true, "Apply approved changes" logs what it would do but calls no write endpoint.
  DRY_RUN: true
};

/** Reads a required Script Property or throws a clear error. */
function getRequiredProperty_(key) {
  var value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value) {
    throw new Error('Missing Script Property "' + key + '". Add it under Project Settings > Script Properties.');
  }
  return value;
}
