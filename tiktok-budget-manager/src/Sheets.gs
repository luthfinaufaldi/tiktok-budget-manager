/**
 * Sheets.gs
 * Pulls data for every configured market, writes suggestions for review,
 * and applies the ones a person ticked, logging every change.
 */

var SUGGESTION_HEADERS = [
  'Approve', 'Market', 'Campaign ID', 'Campaign', 'Action', 'Current budget',
  'Suggested budget', 'Change %', 'Spend', 'Conversions', 'ROAS', 'Target ROAS',
  'Pacing', 'Reason'
];

var LOG_HEADERS = [
  'Timestamp', 'Run by', 'Market', 'Campaign ID', 'Campaign', 'Action',
  'Old budget', 'New budget', 'Reason', 'Result'
];

/** Menu action: build the Suggestions tab from live API data. */
function runSuggestions() {
  var range = lookbackRange_(CONFIG.LOOKBACK_DAYS);
  var rows = [];

  Object.keys(CONFIG.MARKETS).forEach(function (marketCode) {
    var advertiserId = getRequiredProperty_(CONFIG.MARKETS[marketCode].advertiserIdProperty);
    var campaigns = fetchCampaigns_(advertiserId);
    var report = fetchCampaignReport_(advertiserId, range.start, range.end);

    campaigns.forEach(function (c) {
      var perf = report[c.campaign_id] || { spend: 0, conversions: 0, revenue: 0 };
      rows.push({
        market: marketCode,
        campaignId: c.campaign_id,
        campaignName: c.campaign_name,
        dailyBudget: c.budget,
        spend: perf.spend,
        conversions: perf.conversions,
        revenue: perf.revenue,
        daysActive: daysSince_(c.create_time),
        lookbackDays: CONFIG.LOOKBACK_DAYS
      });
    });
  });

  var suggestions = suggestBudgets(rows, CONFIG.MARKETS, CONFIG.RULES);
  writeSuggestions_(suggestions);
  SpreadsheetApp.getActive().toast(suggestions.length + ' campaigns reviewed. Tick Approve on the changes you want, then run Apply.', 'Budget Manager');
}

function writeSuggestions_(suggestions) {
  var sheet = getOrCreateSheet_(CONFIG.SHEETS.suggestions, SUGGESTION_HEADERS);
  sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), SUGGESTION_HEADERS.length).clearContent().removeCheckboxes().setBackground(null);
  if (!suggestions.length) return;

  var order = { PAUSE: 0, DECREASE: 1, INCREASE: 2, HOLD: 3, LEARNING: 4 };
  suggestions.sort(function (a, b) { return order[a.action] - order[b.action]; });

  var values = suggestions.map(function (s) {
    return [false, s.market, String(s.campaignId), s.campaignName, s.action, s.currentBudget,
      s.suggestedBudget, s.changePct, s.spend, s.conversions, s.roas, s.targetRoas, s.pacing, s.reason];
  });
  sheet.getRange(2, 1, values.length, SUGGESTION_HEADERS.length).setValues(values);
  sheet.getRange(2, 1, values.length, 1).insertCheckboxes();

  // Shade rows by action so pauses and cuts stand out at a glance.
  var shade = { PAUSE: '#fde7e7', DECREASE: '#fff4d6', INCREASE: '#e3f6e6', HOLD: null, LEARNING: '#f2f2f2' };
  var backgrounds = suggestions.map(function (s) {
    return SUGGESTION_HEADERS.map(function () { return shade[s.action] || null; });
  });
  sheet.getRange(2, 1, values.length, SUGGESTION_HEADERS.length).setBackgrounds(backgrounds);
  sheet.getRange(2, 8, values.length, 1).setNumberFormat('0%');
  sheet.getRange(2, 13, values.length, 1).setNumberFormat('0%');
}

/** Menu action: apply ticked rows (or log them only, when DRY_RUN is on). */
function applyApprovedChanges() {
  var sheet = SpreadsheetApp.getActive().getSheetByName(CONFIG.SHEETS.suggestions);
  if (!sheet || sheet.getLastRow() < 2) {
    SpreadsheetApp.getActive().toast('Nothing to apply. Run suggestions first.', 'Budget Manager');
    return;
  }
  var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, SUGGESTION_HEADERS.length).getValues();
  var user = Session.getActiveUser().getEmail() || 'unknown';
  var applied = 0;

  data.forEach(function (r, i) {
    var approved = r[0], market = r[1], campaignId = r[2], name = r[3], action = r[4];
    var oldBudget = r[5], newBudget = r[6], reason = r[13];
    if (approved !== true) return;
    if (['INCREASE', 'DECREASE', 'PAUSE'].indexOf(action) === -1) return;

    var resultText;
    try {
      var advertiserId = getRequiredProperty_(CONFIG.MARKETS[market].advertiserIdProperty);
      if (CONFIG.DRY_RUN) {
        resultText = 'DRY RUN (no API call)';
      } else if (action === 'PAUSE') {
        pauseCampaign_(advertiserId, campaignId);
        resultText = 'OK';
      } else {
        updateCampaignBudget_(advertiserId, campaignId, newBudget);
        resultText = 'OK';
      }
      applied++;
    } catch (e) {
      resultText = 'ERROR: ' + e.message;
    }

    logChange_([new Date(), user, market, campaignId, name, action, oldBudget,
      action === 'PAUSE' ? oldBudget : newBudget, reason, resultText]);
    sheet.getRange(i + 2, 1).setValue(false);
  });

  SpreadsheetApp.getActive().toast(applied + ' change(s) processed' + (CONFIG.DRY_RUN ? ' in dry-run mode' : '') + '. See Changes Log.', 'Budget Manager');
}

function logChange_(row) {
  var sheet = getOrCreateSheet_(CONFIG.SHEETS.changesLog, LOG_HEADERS);
  sheet.appendRow(row);
}

function getOrCreateSheet_(name, headers) {
  var ss = SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Lookback window ending yesterday, so today's partial data is excluded. */
function lookbackRange_(days) {
  var tz = Session.getScriptTimeZone();
  var end = new Date();
  end.setDate(end.getDate() - 1);
  var start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  return {
    start: Utilities.formatDate(start, tz, 'yyyy-MM-dd'),
    end: Utilities.formatDate(end, tz, 'yyyy-MM-dd')
  };
}

function daysSince_(createTime) {
  var created = new Date(String(createTime).replace(' ', 'T') + 'Z');
  return Math.floor((Date.now() - created.getTime()) / 86400000);
}
