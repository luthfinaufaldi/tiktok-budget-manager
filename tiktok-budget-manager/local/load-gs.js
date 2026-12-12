// Loads the Apps Script files into one shared scope, the way Apps Script does,
// so the real CONFIG and BudgetEngine code can run under Node.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadGs(files) {
  const context = vm.createContext({ console });
  for (const file of files) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
    vm.runInContext(code, context, { filename: file });
  }
  // Top-level `var` and function declarations become properties of the context.
  return context;
}

module.exports = { loadGs };
