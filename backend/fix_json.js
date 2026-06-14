const fs = require('fs');

// Fix import.service.js
let svc = fs.readFileSync('src/services/import.service.js', 'utf8');
svc = svc.replace(/expenseData:\s*row/g, 'expenseData: JSON.stringify(row)');
fs.writeFileSync('src/services/import.service.js', svc);

// Fix import.controller.js if needed
let ctrl = fs.readFileSync('src/controllers/import.controller.js', 'utf8');
ctrl = ctrl.replace(/res\.json\(\{ \.\.\.job, issues \}\);/g, `
  const parsedIssues = issues.map(i => ({...i, expenseData: i.expenseData ? JSON.parse(i.expenseData) : null}));
  res.json({ ...job, issues: parsedIssues });
`);
fs.writeFileSync('src/controllers/import.controller.js', ctrl);
