/**
 * Menu.gs
 * Adds the Budget Manager menu and an optional daily trigger.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Budget Manager')
    .addItem('1. Pull data & suggest budgets', 'runSuggestions')
    .addItem('2. Apply approved changes', 'applyApprovedChanges')
    .addSeparator()
    .addItem('Schedule daily suggestions (8am)', 'installDailyTrigger')
    .addItem('Remove daily schedule', 'removeDailyTrigger')
    .addToUi();
}

/** Refreshes suggestions every morning. Applying stays a manual, reviewed step. */
function installDailyTrigger() {
  removeDailyTrigger();
  ScriptApp.newTrigger('runSuggestions').timeBased().everyDays(1).atHour(8).create();
  SpreadsheetApp.getActive().toast('Suggestions will refresh daily around 8am.', 'Budget Manager');
}

function removeDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runSuggestions') ScriptApp.deleteTrigger(t);
  });
}
