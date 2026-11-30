const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questionnaire } = require('../questionnaire');
const { runningMatches } = require('../../client/src/questionnaire.js');

const entries = questionnaire.filter(({ slug }) => ['pmjjby', 'pm-surya-ghar', 'jan-aushadhi'].includes(slug));
const answer = (key, value) => ({ group: 'profile', key, value });
const before = [answer('age', 32), answer('citizen', 'yes'), answer('savings', 'yes')];
const checked = [...before, answer('autoDebit', 'yes')];

test('the count waits for offered core questions and omits public listings', () => {
  assert.equal(runningMatches(entries, before).ready, false);
  const preview = runningMatches(entries, checked);
  assert.equal(preview.ready, true);
  assert.deepEqual([...preview.likely], ['pmjjby']);
  assert.equal(preview.possible, 1);
});

test('uncertain submissions cannot promote a new likely match and skipped checks stay unresolved', () => {
  const unknown = runningMatches(entries, [...before, answer('autoDebit', 'unknown')], undefined, new Set());
  assert.equal(unknown.ready, true);
  assert.equal(unknown.likely.size, 0);
  assert.equal(unknown.possible, 2);
  const skip = runningMatches(entries, before, undefined, new Set(['pmjjby']));
  assert.equal(skip.likely.size, 0);
  assert.equal(skip.possible, 2);
  const scopeChanged = runningMatches(entries, checked, undefined, new Set());
  assert.equal(scopeChanged.likely.size, 0);
  assert.equal(scopeChanged.possible, 2);
});
