const assert = require('node:assert/strict');
const { test } = require('node:test');
const catalogue = require('../catalog');
const holdout = require('./fixtures/chat-pass14.json');
const evaluation = require('./fixtures/chat-model-evaluation.json');
const training = require('../../client/scripts/chat-intent-examples.json');
const customerTraining = require('../../client/scripts/chat-customer-examples.json');
const followupTraining = require('../../client/scripts/chat-followup-examples.json');
const followupEvaluation = require('./fixtures/chat-followup-evaluation.json');
const secondFollowupTraining = require('../../client/scripts/chat-followup-2-examples.json');
const secondFollowupEvaluation = require('./fixtures/chat-followup-2-evaluation.json');
const additionalFollowupTraining = require('../../client/scripts/chat-followup-3-to-5-examples.json');
const additionalFollowupEvaluation = require('./fixtures/chat-followup-3-to-5-evaluation.json');
const { assistedReply } = require('../../client/src/assistedHelp.js');
const { predictChatIntent } = require('../../client/src/chatIntents.js');
const { helpReply } = require('../../client/src/helpTopics.js');
const { createSchemeSearch, normalizeSearch } = require('../../client/src/schemeSearch.js');
const { getText, languages } = require('../../client/src/locales/index.js');

const t = (key) => getText('en', key);
const search = createSchemeSearch(catalogue, 'en', t);
const trainingExamples = [training, customerTraining, followupTraining, secondFollowupTraining, additionalFollowupTraining]
  .flatMap((batch) => Object.values(batch).flat());
const trainedOn = new Set(trainingExamples.map(normalizeSearch));
const novel = [
  ['beti ka school kharcha kaise sambhalein', 'girlsEducation'],
  ['बेटी के कॉलेज की फीस में सहायता', 'girlsEducation'],
  ['hospital ke ilaaj mein sahayata', 'health'],
  ['kheti kharcha sambhalna hai', 'farming'],
  ['chhoti dukaan ke liye paiso ki madad', 'business'],
];

test('the trained model recognizes five unseen queries missed by catalogue keywords', () => {
  for (const [query, intent] of novel) {
    assert.equal(trainedOn.has(normalizeSearch(query)), false);
    assert.equal(predictChatIntent(query), intent);
    assert.equal(helpReply(query, t, search).topic, 'fallback');
    const reply = assistedReply(query, t, search, catalogue);
    assert.ok(reply.schemes?.length || reply.askRegion?.length, query);
  }
});

test('region clarification only offers catalogue states and narrows to those plus nationwide listings', () => {
  const reply = assistedReply(novel[0][0], t, search, catalogue);
  assert.ok(reply.askRegion.includes('Tamil Nadu'));
  const narrowed = assistedReply('Tamil Nadu', t, search, catalogue, reply.candidates);
  assert.ok(narrowed.schemes.some((scheme) => scheme.state === 'Tamil Nadu'));
  assert.ok(narrowed.schemes.every((scheme) => catalogue.includes(scheme) && (scheme.level !== 'state' || scheme.state === 'Tamil Nadu')));
  const allIndia = assistedReply('All India', t, search, catalogue, reply.candidates);
  assert.ok(allIndia.schemes.every((scheme) => scheme.level !== 'state'));
  assert.deepEqual(assistedReply('Can you check my Aadhaar status?', t, search, catalogue, reply.candidates), { topic: 'fallback' });
});

test('the homepage example opens the same catalogue discovery in every language', () => {
  const expected = assistedReply(t('homeChatExample'), t, search, catalogue);
  assert.ok(expected.askRegion?.length);
  for (const { code } of languages) {
    const local = (key) => getText(code, key);
    const index = createSchemeSearch(catalogue, code, local);
    const actual = assistedReply(local('homeChatExample'), local, index, catalogue);
    assert.deepEqual(actual.askRegion, expected.askRegion, code);
  }
});

test('the original 40 questions remain out of training and keep actionable or safe replies', () => {
  assert.equal(holdout.length, 40);
  for (const { q, lang } of holdout) {
    assert.equal(trainedOn.has(normalizeSearch(q)), false, q);
    const local = (key) => getText(lang, key);
    const index = createSchemeSearch(catalogue, lang, local);
    const original = helpReply(q, local, index);
    const assisted = assistedReply(q, local, index, catalogue);
    if (original.named || original.topic) assert.deepEqual(assisted, original, q);
    if (original.schemes) assert.ok(assisted.schemes?.length || assisted.askRegion?.length, q);
  }
});

test('the combined training set has 3,162 unique questions and stays separate from the benchmarks', () => {
  assert.equal(Object.values(customerTraining).flat().length, 900);
  assert.equal(Object.values(followupTraining).flat().length, 240);
  assert.equal(Object.values(secondFollowupTraining).flat().length, 239);
  assert.equal(Object.values(additionalFollowupTraining).flat().length, 719);
  assert.equal(trainingExamples.length, 3162);
  assert.equal(trainedOn.size, trainingExamples.length);
  assert.ok(Object.values(training).every((rows) => rows.length === 133));
  for (const [, text] of evaluation) assert.equal(trainedOn.has(normalizeSearch(text)), false, text);
});

test('the three latest holdouts stay separate and retain the previous model scores', () => {
  assert.equal(additionalFollowupEvaluation.length, 180);
  const evaluationKeys = new Set(additionalFollowupEvaluation.map(({ text }) => normalizeSearch(text)));
  assert.equal(evaluationKeys.size, 180);
  const previousHoldouts = new Set([...followupEvaluation, ...secondFollowupEvaluation, ...holdout]
    .map((row) => normalizeSearch(row.text ?? row.q)));
  for (const [, text] of evaluation) previousHoldouts.add(normalizeSearch(text));
  for (const key of evaluationKeys) {
    assert.equal(trainedOn.has(key), false, key);
    assert.equal(previousHoldouts.has(key), false, key);
  }
  for (const [batch, previous] of [[3, 37], [4, 27], [5, 31]]) {
    const prompts = additionalFollowupEvaluation.filter((row) => row.batch === batch);
    assert.equal(prompts.length, 60);
    for (const language of ['en', 'hi', 'hinglish']) {
      assert.equal(prompts.filter((row) => row.language === language).length, 20);
    }
    const correct = prompts.filter(({ intent, text }) => (predictChatIntent(text) ?? 'other') === intent).length;
    assert.ok(correct >= previous, 'Batch ' + batch + ' scored ' + correct + ' of 60');
  }
});

for (const [name, prompts, previousScores] of [
  ['first follow-up', followupEvaluation, { en: 11, hi: 10, hinglish: 12 }],
  ['second follow-up', secondFollowupEvaluation, { en: 12, hi: 9, hinglish: 9 }],
]) {
  test(name + ' evaluation stays out of training and retains the previous model scores', () => {
    assert.equal(prompts.length, 60);
    const evaluationKeys = new Set(prompts.map(({ text }) => normalizeSearch(text)));
    assert.equal(evaluationKeys.size, 60);
    for (const key of evaluationKeys) assert.equal(trainedOn.has(key), false, key);
    for (const [language, previous] of Object.entries(previousScores)) {
      const localized = prompts.filter((row) => row.language === language);
      assert.equal(localized.length, 20);
      const correct = localized.filter(({ intent, text }) => (predictChatIntent(text) ?? 'other') === intent).length;
      assert.ok(correct >= previous, language + ' scored ' + correct + ' of ' + localized.length);
    }
  });
}

test('the 24-question intent benchmark retains its accuracy and declines all unrelated prompts', () => {
  assert.equal(evaluation.length, 24);
  let correct = 0;
  for (const [expected, text] of evaluation) {
    const actual = predictChatIntent(text);
    if (expected === null) assert.equal(actual, null, text);
    if (actual === expected) correct++;
  }
  assert.ok(correct >= 22, 'Expected at least 22 correct intent decisions on the fixed benchmark, got ' + correct);
});
