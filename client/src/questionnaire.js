import { effectiveInputs, evaluateLegacy, evaluateProfile } from './eligibilityMatcher.mjs';
import { schemeTitle } from './eligibilityContent.js';
import { getText } from './locales/index.js';
import { localizedScheme } from './schemeText.js';

const coreProfileKeys = ['age', 'citizen', 'savings', 'autoDebit'];

const profileLabels = {
  age: 'profileAge',
  savings: 'profileSavings',
  autoDebit: 'profileDebit',
};

export function entryTitle(entry, lang) {
  return entry.title ? localizedScheme(entry, 'title', lang) : schemeTitle(lang, entry.slug);
}

export function questionReviewKey(entry, key) {
  return entry.criteria?.[key]?.question ? 'question.' + entry.slug + '.' + key : profileLabels[key] ?? key;
}

export function questionLabel(entry, key, suppliedText) {
  return suppliedText ?? entry.criteria?.[key]?.question ?? getText('en', questionReviewKey(entry, key));
}

export function matcherInputs(records) {
  const inputs = { answers: {}, profile: {} };
  for (const { group, key, value } of records) {
    if (value !== 'skipped') inputs[group][key] = value;
  }
  return inputs;
}

export function remainingQuestions(entries, records, single, requestedScheme) {
  const { answers, profile } = matcherInputs(records);
  const { effectiveAnswers, effectiveProfile } = effectiveInputs(answers, profile);
  const questions = new Map();
  const skipped = new Set(records.filter(({ value }) => value === 'skipped').map(({ id }) => id));
  for (const entry of entries) {
    if (entry.publicAccess || !entry.criteria) continue;
    const { checks } = entry.group === 'answers'
      ? evaluateLegacy(single ? answers : effectiveAnswers, entry)
      : evaluateProfile(effectiveProfile, entry.criteria);
    if (checks.some(({ status }) => status === 'unmatched')) continue;
    for (const { key, status } of checks) {
      if (status !== 'unanswered') continue;
      const group = !single && key === 'citizen' ? 'profile' : entry.group;
      const id = `${group}:${key}`;
      if (!skipped.has(id) && !questions.has(id)) questions.set(id, { entry, id, group, key });
    }
  }
  const ordered = [...questions.values()];
  if (single) return ordered;
  function priority({ entry, group, key }) {
    if (entry.slug === requestedScheme) return 0;
    return group === 'profile' && coreProfileKeys.includes(key) ? 1 + coreProfileKeys.indexOf(key) : 5;
  }
  return ordered.sort((a, b) => priority(a) - priority(b));
}

export function replayAnswers(entries, prefix, records, single, requestedScheme) {
  const kept = [...prefix];
  for (const record of records) {
    if (remainingQuestions(entries, kept, single, requestedScheme).some(({ id }) => id === record.id)) {
      kept.push(record);
    }
  }
  return kept;
}

export function runningMatches(entries, records, requestedScheme, previousLikely) {
  const { answers, profile } = matcherInputs(records);
  const { effectiveAnswers, effectiveProfile } = effectiveInputs(answers, profile);
  const likely = new Set();
  const possibleSlugs = new Set();
  for (const entry of entries) {
    if (entry.publicAccess || !entry.criteria || !Object.keys(entry.criteria).length) continue;
    const { status, checks } = entry.group === 'answers'
      ? evaluateLegacy(effectiveAnswers, entry)
      : evaluateProfile(effectiveProfile, entry.criteria);
    if (status === 'matched' && checks.length && (!previousLikely || previousLikely.has(entry.slug))) {
      likely.add(entry.slug);
    } else if (status === 'review' || (status === 'matched' && checks.length)) {
      possibleSlugs.add(entry.slug);
    }
  }
  const isCore = ({ group, key }) => group === 'profile' && coreProfileKeys.includes(key);
  const ready = records.some(isCore) && !remainingQuestions(entries, records, false, requestedScheme).some(isCore);
  return { likely, possible: possibleSlugs.size, possibleSlugs, ready };
}

export const coreIds = [
  'profile:age', 'profile:citizen', 'profile:savings', 'profile:autoDebit',
  'profile:aicteIncome', 'profile:aicteOtherAid', 'profile:aicteCourse', 'profile:minorAge',
  'answers:land', 'answers:poverty',
];

export function basicQuestions(entries) {
  const available = new Map(remainingQuestions(entries, [], false).map((question) => [question.id, question]));
  return coreIds.map((id) => available.get(id)).filter(Boolean);
}

function evaluation(entry, inputs) {
  return entry.group === 'answers' ? evaluateLegacy(inputs.effectiveAnswers, entry)
    : evaluateProfile(inputs.effectiveProfile, entry.criteria ?? {});
}

export function unansweredResults(entries) {
  const inputs = effectiveInputs({}, {});
  return entries.map((entry) => ({ slug: entry.slug, ...evaluation(entry, inputs) }));
}

function activeEntries(entries, records) {
  const { answers, profile } = matcherInputs(records);
  const inputs = effectiveInputs(answers, profile);
  return entries.filter((entry) => !entry.publicAccess && entry.category
    && !evaluation(entry, inputs).checks.some(({ status }) => status === 'unmatched'));
}

export function narrowingCategories(entries, records) {
  return [...new Set(activeEntries(entries, records).filter((entry) =>
    remainingQuestions([entry], records, false).some(({ id }) => !coreIds.includes(id)))
    .map(({ category }) => category))].sort();
}

export function extraQuestions(entries, records, categories, requestedScheme) {
  const scoped = activeEntries(entries, records).filter(({ category }) => categories.includes(category));
  const questions = remainingQuestions(scoped, records, false, requestedScheme)
    .filter(({ id }) => !coreIds.includes(id));
  const impact = new Map();
  for (const entry of scoped) {
    for (const { id, key } of remainingQuestions([entry], records, false)) {
      const rule = entry.criteria[key];
      const rulesOut = entry.group === 'answers' ? rule === 'yes' && !entry.reviewCriteria?.includes(key)
        : rule.equals === 'yes' && !rule.reviewWhenDifferent;
      if (rulesOut) impact.set(id, (impact.get(id) ?? 0) + 1);
    }
  }
  return questions.sort((a, b) => (impact.get(b.id) ?? 0) - (impact.get(a.id) ?? 0));
}

export function displayedMatchBucket(entry, result, preview) {
  if (entry.publicAccess) return 'public';
  return preview?.possibleSlugs.has(result.slug) ? 'review' : result.status;
}
