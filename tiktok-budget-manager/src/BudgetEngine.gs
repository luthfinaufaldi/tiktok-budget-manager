/**
 * BudgetEngine.gs
 * Pure decision logic: takes campaign performance rows and returns budget
 * suggestions. No Apps Script services are used here, so the same file runs
 * in Node for local testing (see local/run-demo.js and local/engine.test.js).
 */

var ACTIONS = {
  INCREASE: 'INCREASE',
  DECREASE: 'DECREASE',
  HOLD: 'HOLD',
  PAUSE: 'PAUSE',
  LEARNING: 'LEARNING'
};

/**
 * @param {Object} row  one campaign over the lookback window:
 *   { market, campaignId, campaignName, dailyBudget, spend, conversions,
 *     revenue, daysActive, lookbackDays }
 * @param {Object} market  market config: { targetRoas, targetCpa }
 * @param {Object} rules   CONFIG.RULES
 * @return {Object} suggestion with action, suggestedBudget, changePct, reason
 */
function suggestBudget(row, market, rules) {
  var budget = Number(row.dailyBudget) || 0;
  var spend = Number(row.spend) || 0;
  var conversions = Number(row.conversions) || 0;
  var revenue = Number(row.revenue) || 0;
  var lookbackDays = Number(row.lookbackDays) || 7;

  var roas = spend > 0 ? revenue / spend : 0;
  var cpa = conversions > 0 ? spend / conversions : null;
  var roasRatio = market.targetRoas > 0 ? roas / market.targetRoas : 0;
  var pacing = budget > 0 ? spend / (budget * lookbackDays) : 0;

  var base = {
    market: row.market,
    campaignId: row.campaignId,
    campaignName: row.campaignName,
    currentBudget: round2_(budget),
    spend: round2_(spend),
    conversions: conversions,
    roas: round2_(roas),
    targetRoas: market.targetRoas,
    cpa: cpa === null ? null : round2_(cpa),
    pacing: round2_(pacing)
  };

  function result(action, newBudget, reason) {
    var nb = round2_(newBudget);
    return Object.assign({}, base, {
      action: action,
      suggestedBudget: nb,
      changePct: budget > 0 ? round2_((nb - budget) / budget) : 0,
      reason: reason
    });
  }

  // 1. Too new to judge: let the algorithm finish learning.
  if ((Number(row.daysActive) || 0) < rules.minDaysActive) {
    return result(ACTIONS.LEARNING, budget, 'Active ' + row.daysActive + 'd (< ' + rules.minDaysActive + 'd), still learning');
  }

  // 2. Pause triggers come before anything else.
  var zeroConvLimit = rules.pauseZeroConvSpendMultiple * market.targetCpa;
  if (conversions === 0 && spend >= zeroConvLimit) {
    return result(ACTIONS.PAUSE, budget, 'Spent ' + fmt_(spend) + ' with 0 conversions (limit ' + fmt_(zeroConvLimit) + ')');
  }
  if (spend >= rules.minSpendForDecision && roasRatio < rules.pauseRoasRatio) {
    return result(ACTIONS.PAUSE, budget, 'ROAS ' + fmt_(roas) + ' is below ' + Math.round(rules.pauseRoasRatio * 100) + '% of target ' + fmt_(market.targetRoas));
  }

  // 3. Not enough spend to make a call.
  if (spend < rules.minSpendForDecision) {
    return result(ACTIONS.HOLD, budget, 'Spend ' + fmt_(spend) + ' below decision threshold ' + fmt_(rules.minSpendForDecision));
  }

  // 4. Scale up winners, but only when the budget is actually the constraint.
  if (roasRatio >= rules.scaleUpRoasRatio) {
    if (pacing < rules.minPacingToScale) {
      return result(ACTIONS.HOLD, budget, 'ROAS strong (' + fmt_(roas) + ') but only ' + pct_(pacing) + ' of budget used, so more budget would not be spent');
    }
    // Step size grows with how far above target we are, capped at maxChangePct.
    var upPct = Math.min(rules.maxChangePct, (roasRatio - 1) / 2);
    return result(ACTIONS.INCREASE, budget * (1 + upPct), 'ROAS ' + fmt_(roas) + ' vs target ' + fmt_(market.targetRoas) + ' (' + pct_(roasRatio) + '), pacing ' + pct_(pacing));
  }

  // 5. Cut underperformers, capped and floored.
  if (roasRatio < rules.scaleDownRoasRatio) {
    var downPct = Math.min(rules.maxChangePct, (1 - roasRatio) / 2);
    var target = Math.max(rules.minDailyBudget, budget * (1 - downPct));
    if (target >= budget) {
      return result(ACTIONS.HOLD, budget, 'Below target but already at the ' + fmt_(rules.minDailyBudget) + ' floor');
    }
    var floored = target === rules.minDailyBudget ? ' (floored)' : '';
    return result(ACTIONS.DECREASE, target, 'ROAS ' + fmt_(roas) + ' vs target ' + fmt_(market.targetRoas) + ' (' + pct_(roasRatio) + ')' + floored);
  }

  return result(ACTIONS.HOLD, budget, 'ROAS ' + fmt_(roas) + ' within range of target ' + fmt_(market.targetRoas));
}

/** Runs suggestBudget over many rows. Rows for unknown markets are skipped with a warning. */
function suggestBudgets(rows, markets, rules) {
  var out = [];
  rows.forEach(function (row) {
    var market = markets[row.market];
    if (!market) {
      out.push({ market: row.market, campaignId: row.campaignId, campaignName: row.campaignName, action: ACTIONS.HOLD, reason: 'Unknown market, no target configured' });
      return;
    }
    out.push(suggestBudget(row, market, rules));
  });
  return out;
}

function round2_(n) { return Math.round(n * 100) / 100; }
function fmt_(n) { return (Math.round(n * 100) / 100).toString(); }
function pct_(r) { return Math.round(r * 100) + '%'; }

// Lets Node's require() load this file for local tests. Ignored by Apps Script.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { suggestBudget: suggestBudget, suggestBudgets: suggestBudgets, ACTIONS: ACTIONS };
}
