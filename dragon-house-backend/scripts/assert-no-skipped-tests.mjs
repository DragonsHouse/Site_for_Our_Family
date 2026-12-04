/* global process, console */
// Fails the CI job when the vitest JSON report contains skipped/todo tests or failures.
// Usage: node scripts/assert-no-skipped-tests.mjs <vitest-report.json>
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/assert-no-skipped-tests.mjs <vitest-report.json>');
  process.exit(2);
}

const report = JSON.parse(readFileSync(file, 'utf8'));
const notRun = [];
for (const suite of report.testResults ?? []) {
  for (const test of suite.assertionResults ?? []) {
    if (test.status === 'skipped' || test.status === 'pending' || test.status === 'todo') {
      notRun.push(`${suite.name?.split(/[\\/]src[\\/]/u).pop() ?? suite.name}: ${test.fullName ?? test.title}`);
    }
  }
}

console.log(
  `Tests: total=${report.numTotalTests} passed=${report.numPassedTests} failed=${report.numFailedTests} skipped=${report.numPendingTests} todo=${report.numTodoTests}`,
);

if (!report.numTotalTests) {
  console.error('No tests were executed.');
  process.exit(1);
}
if (report.numFailedTests > 0) {
  console.error(`${report.numFailedTests} test(s) failed.`);
  process.exit(1);
}
if (notRun.length > 0 || report.numPendingTests > 0 || report.numTodoTests > 0) {
  console.error('Skipped tests are not allowed in CI (PostgreSQL integration tests must run):');
  for (const name of notRun.slice(0, 50)) console.error(` - ${name}`);
  process.exit(1);
}
console.log('OK: no skipped tests.');
