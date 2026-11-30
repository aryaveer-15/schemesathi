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
  for (const { group, key, value } of records) inputs[group][key] = value;
  return inputs;
}

export function remainingQuestions(entries, records, single, requestedScheme) {
  const { answers, profile } = matcherInputs(records);
  const { effectiveAnswers, effectiveProfile } = effectiveInputs(answers, profile);
  const questions = new Map();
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
      if (!questions.has(id)) questions.set(id, { entry, id, group, key });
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
  let possible = 0;
  for (const entry of entries) {
    if (entry.publicAccess || !entry.criteria || !Object.keys(entry.criteria).length) continue;
    const { status, checks } = entry.group === 'answers'
      ? evaluateLegacy(effectiveAnswers, entry)
      : evaluateProfile(effectiveProfile, entry.criteria);
    if (status === 'matched' && checks.length && (!previousLikely || previousLikely.has(entry.slug))) {
      likely.add(entry.slug);
    } else if (status === 'review' || (status === 'matched' && checks.length)) {
      possible++;
    }
  }
  const isCore = ({ group, key }) => group === 'profile' && coreProfileKeys.includes(key);
  const ready = records.some(isCore) && !remainingQuestions(entries, records, false, requestedScheme).some(isCore);
  return { likely, possible, ready };
}
