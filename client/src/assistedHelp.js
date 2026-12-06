import { predictChatIntent } from './chatIntents.js';
import { helpReply } from './helpTopics.js';
import { normalizeSearch } from './schemeSearch.js';
import { stateLabel } from './schemeText.js';
import { getText } from './locales/index.js';

const catalogueQueries = {
  girlsEducation: 'girls education',
  education: 'scholarship',
  farming: 'farmer',
  housing: 'housing',
  pension: 'pension',
  health: 'health',
  business: 'business',
};
const personalRequest = /\p{Nd}|\b(?:eligible|eligibility|qualif\w*|deadline|last date|income limit|age limit|status|approve|aadhaar|passport|password|documents?)\b|(?:पात्रता|आधार|अंतिम तिथि|स्थिति|आय सीमा)/iu;
const nationwide = '*';

function suggestions(matches, state) {
  const scoped = state ? matches.filter((scheme) => scheme.level !== 'state' || scheme.state === state) : matches;
  return scoped.length ? {
    schemes: scoped.slice(0, 4),
    suggested: scoped.map(({ slug }) => slug),
  } : { topic: 'fallback' };
}

function availableRegions(schemes) {
  return [...new Set(schemes.filter((scheme) => scheme.level === 'state' && scheme.state).map(({ state }) => state))].sort();
}

export function assistedReply(message, t, search, catalog, pending = []) {
  // The localized homepage example uses the same catalogue lookup in every locale.
  if (normalizeSearch(message) === normalizeSearch(t('homeChatExample'))) {
    message = getText('en', 'homeChatExample');
  }
  const query = normalizeSearch(message);
  const stateTerms = availableRegions(catalog).map((state) => ({
    state, labels: [normalizeSearch(state), normalizeSearch(stateLabel(state, t))],
  }));
  if (pending.length) {
    const selected = stateTerms.find(({ labels }) => labels.includes(query));
    if (selected || ['nationwide', 'all india', normalizeSearch(t('allIndia'))].includes(query)) {
      return suggestions(pending, selected?.state ?? nationwide);
    }
  }

  const existing = helpReply(message, t, search);
  if (personalRequest.test(query) || existing.named || (existing.topic && existing.topic !== 'fallback')
    || search.named(query).length) return existing;

  const intent = predictChatIntent(query);
  if (!intent) return existing;
  // A broad intent cannot establish a specific course, subgroup, or benefit request.
  if (existing.topic === 'fallback' && /\b(?:engineering|disabilit\w*|tractor)\b|(?:इंजीनियरिंग|दिव्यांग|ट्रैक्टर)/iu.test(query)) {
    return existing;
  }
  const matches = existing.schemes && intent !== 'girlsEducation' ? [] : search.find(catalogueQueries[intent]);
  if (!matches.length) return existing;

  const selected = stateTerms.find(({ labels }) => labels.some((label) => (' ' + query + ' ').includes(' ' + label + ' ')));
  // Keep results already narrowed by catalogue keywords. A learned broad intent
  // must not take precedence over a specific existing search result.
  if (existing.schemes && selected) return existing;
  const regions = availableRegions(matches);
  if (!selected && regions.length) return { askRegion: regions, candidates: matches };
  return suggestions(matches, selected?.state);
}
