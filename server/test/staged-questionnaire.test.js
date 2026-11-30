const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questionnaire } = require('../questionnaire');
const { basicQuestions, displayedMatchBucket, extraQuestions, matcherInputs, narrowingCategories,
  remainingQuestions, runningMatches } = require('../../client/src/questionnaire.js');
const { effectiveInputs, evaluateLegacy, evaluateProfile } = require('../../client/src/eligibilityMatcher.mjs');

const core = basicQuestions(questionnaire);
const profiles = {
  'Small farmer': { age: 42, citizen: 'yes', savings: 'yes', autoDebit: 'unknown', land: 'yes', area: 'rural' },
  'College student': { age: 20, citizen: 'yes', savings: 'yes', autoDebit: 'no', csssCourse: 'yes' },
  'Woman over 60': { age: 67, citizen: 'yes', savings: 'yes', autoDebit: 'no', adultWoman: 'yes' },
  'Street vendor': { age: 38, citizen: 'yes', savings: 'yes', autoDebit: 'unknown', streetVendor: 'yes' },
  'Pregnant woman': { age: 27, citizen: 'yes', savings: 'unknown', autoDebit: 'unknown', adultWoman: 'yes', maternityStage: 'yes' },
  'Person with a disability': { age: 32, citizen: 'yes', savings: 'unknown', autoDebit: 'unknown', sakshamDisability: 'yes' },
};

test('the fixed core uses ten distinct catalogue questions and scope limits extra questions', () => {
  const original = remainingQuestions(questionnaire, [], false);
  assert.equal(core.length, 10);
  assert.equal(new Set(core.map(({ id }) => id)).size, 10);
  for (const question of core) assert.deepEqual(question, original.find(({ id }) => id === question.id));
  const answered = core.map((q) => ({ ...q, value: q.key === 'age' ? 32 : 'unknown' }));
  assert.ok(narrowingCategories(questionnaire, answered).includes('agriculture'));
  const extras = extraQuestions(questionnaire, answered, ['agriculture']);
  assert.ok(extras.length > 0);
  assert.ok(extras.every(({ entry, id }) => entry.category === 'agriculture' && !core.some((q) => q.id === id)));
  assert.deepEqual(extraQuestions(questionnaire, answered, []), []);
});

const focus = [
  ['agriculture', 45], ['education', 47], ['health', 43],
  ['finance', 49], ['women', 50], ['health', 50],
];

Object.entries(profiles).forEach(([name, values], index) => {
  test(name + ' core and scoped results agree with the preview without promotions from missing answers', () => {
    const [category, possibleAfterCore] = focus[index];
    const records = [];
    let preview = runningMatches(questionnaire, records);
    function submit(q, value) {
      records.push({ ...q, value });
      const old = preview;
      const uncertain = value === 'unknown' || value === 'skipped';
      preview = runningMatches(questionnaire, records, undefined, uncertain ? old.likely : undefined);
      if (uncertain) assert.ok([...preview.likely].every((slug) => old.likely.has(slug)));
    }
    function checkResultGroups() {
      const { answers, profile } = matcherInputs(records);
      assert.ok(!Object.values({ ...answers, ...profile }).includes('skipped'));
      const { effectiveAnswers, effectiveProfile } = effectiveInputs(answers, profile);
      const buckets = questionnaire.map((entry) => {
        const status = entry.group === 'answers'
          ? evaluateLegacy(effectiveAnswers, entry).status : evaluateProfile(effectiveProfile, entry.criteria).status;
        return displayedMatchBucket(entry, { slug: entry.slug, status }, preview);
      });
      assert.equal(buckets.filter((bucket) => bucket === 'matched').length, preview.likely.size);
      assert.equal(buckets.filter((bucket) => bucket === 'review').length, preview.possible);
    }
    core.forEach((question) => submit(question, values[question.key] ?? 'unknown'));
    assert.equal(preview.possible, possibleAfterCore);
    checkResultGroups();
    let extra = extraQuestions(questionnaire, records, [category])[0];
    assert.ok(extra);
    while (extra) {
      assert.equal(extra.entry.category, category);
      submit(extra, values[extra.key] ?? (records.length % 2 ? 'unknown' : 'skipped'));
      extra = extraQuestions(questionnaire, records, [category])[0];
    }
    checkResultGroups();
  });
});
