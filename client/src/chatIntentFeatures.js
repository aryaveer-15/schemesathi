import { normalizeSearch } from './schemeSearch.js';
import { questionWords } from './searchTerms.js';

const generic = new Set(['madad', 'sahayata', 'sahara', 'मदद', 'सहायता', 'support', 'financial', 'aid']);

export function intentFeatures(text) {
  const words = normalizeSearch(text).split(' ').filter((word) => word && !questionWords.has(word) && !generic.has(word));
  const features = new Set(words.map((word) => 'word:' + word));
  for (const [index, word] of words.entries()) {
    if (index > 0) features.add('pair:' + words[index - 1] + ' ' + word);
    const letters = [...word];
    for (let start = 0; start + 3 <= letters.length; start++) {
      features.add('gram:' + letters.slice(start, start + 3).join(''));
    }
  }
  return features;
}
