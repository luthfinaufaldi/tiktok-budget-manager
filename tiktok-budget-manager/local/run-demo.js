// Runs the budget engine on the synthetic CSV and prints the suggestions.
// Usage: node local/run-demo.js [path/to/file.csv] [--markdown]
const fs = require('fs');
const path = require('path');
const { loadGs } = require('./load-gs');

const gs = loadGs(['Config.gs', 'BudgetEngine.gs']);
const csvArg = process.argv.slice(2).find((a) => !a.startsWith('--'));
const csvPath = csvArg || path.join(__dirname, '..', 'sample-data', 'campaign_performance_7d.csv');

const [header, ...lines] = fs.readFileSync(csvPath, 'utf8').trim().split(/\r?\n/);
const cols = header.split(',');
const rows = lines.map((line) => {
  const v = Object.fromEntries(line.split(',').map((x, i) => [cols[i], x]));
  return {
    market: v.market,
    campaignId: v.campaign_id,
    campaignName: v.campaign_name,
    dailyBudget: Number(v.daily_budget),
    spend: Number(v.spend_7d),
    conversions: Number(v.conversions_7d),
    revenue: Number(v.revenue_7d),
    daysActive: Number(v.days_active),
    lookbackDays: gs.CONFIG.LOOKBACK_DAYS,
  };
});

const results = gs.suggestBudgets(rows, gs.CONFIG.MARKETS, gs.CONFIG.RULES);

const pct = (r) => (r > 0 ? '+' : '') + Math.round(r * 100) + '%';
const table = results.map((s) => ({
  Campaign: s.campaignName,
  Action: s.action,
  Budget: `${s.currentBudget} → ${s.suggestedBudget}`,
  Change: pct(s.changePct),
  ROAS: `${s.roas} / ${s.targetRoas}`,
  Pacing: Math.round(s.pacing * 100) + '%',
  Reason: s.reason,
}));

if (process.argv.includes('--markdown')) {
  const keys = Object.keys(table[0]);
  console.log('| ' + keys.join(' | ') + ' |');
  console.log('|' + keys.map(() => ' --- ').join('|') + '|');
  for (const r of table) console.log('| ' + keys.map((k) => String(r[k]).replace(/\|/g, '\\|')).join(' | ') + ' |');
} else {
  console.table(table);
  const counts = results.reduce((acc, s) => ((acc[s.action] = (acc[s.action] || 0) + 1), acc), {});
  console.log('\nSummary:', counts);
}
