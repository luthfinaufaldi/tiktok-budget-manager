// Unit tests for the budget rules. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGs } = require('./load-gs');

const gs = loadGs(['Config.gs', 'BudgetEngine.gs']);
const RULES = gs.CONFIG.RULES;
const MARKET = { targetRoas: 3, targetCpa: 25 };

const row = (over = {}) => ({
  market: 'SG', campaignId: 'X', campaignName: 'Test', dailyBudget: 100,
  spend: 700, conversions: 30, revenue: 2100, daysActive: 30, lookbackDays: 7, ...over,
});

test('never increases by more than the cap', () => {
  const s = gs.suggestBudget(row({ revenue: 7000 }), MARKET, RULES); // ROAS 10
  assert.equal(s.action, 'INCREASE');
  assert.equal(s.suggestedBudget, 120);
});

test('never decreases by more than the cap', () => {
  const s = gs.suggestBudget(row({ revenue: 1050 }), MARKET, RULES); // ROAS 1.5, 50% of target
  assert.equal(s.action, 'DECREASE');
  assert.equal(s.suggestedBudget, 80);
});

test('never goes below the floor', () => {
  const s = gs.suggestBudget(row({ dailyBudget: 22, spend: 150, revenue: 300 }), MARKET, RULES);
  assert.equal(s.action, 'DECREASE');
  assert.equal(s.suggestedBudget, RULES.minDailyBudget);
});

test('holds when already at the floor', () => {
  const s = gs.suggestBudget(row({ dailyBudget: 20, spend: 139, revenue: 300 }), MARKET, RULES);
  assert.equal(s.action, 'HOLD');
});

test('pauses after spending 3x target CPA with no conversions', () => {
  const s = gs.suggestBudget(row({ spend: 80, conversions: 0, revenue: 0 }), MARKET, RULES);
  assert.equal(s.action, 'PAUSE');
});

test('pauses when ROAS is far below target', () => {
  const s = gs.suggestBudget(row({ spend: 200, revenue: 100, conversions: 2 }), MARKET, RULES);
  assert.equal(s.action, 'PAUSE');
});

test('does not scale a winner that is not spending its budget', () => {
  const s = gs.suggestBudget(row({ spend: 400, revenue: 2000 }), MARKET, RULES); // 57% pacing
  assert.equal(s.action, 'HOLD');
});

test('leaves new campaigns in learning', () => {
  const s = gs.suggestBudget(row({ daysActive: 1, revenue: 0, conversions: 0 }), MARKET, RULES);
  assert.equal(s.action, 'LEARNING');
});

test('holds when spend is below the decision threshold', () => {
  const s = gs.suggestBudget(row({ spend: 30, revenue: 20, conversions: 1 }), MARKET, RULES);
  assert.equal(s.action, 'HOLD');
});

test('holds inside the target band', () => {
  const s = gs.suggestBudget(row({ revenue: 2200 }), MARKET, RULES); // ROAS 3.14
  assert.equal(s.action, 'HOLD');
});
