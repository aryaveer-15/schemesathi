import { readFileSync, writeFileSync } from 'node:fs';
import { intentFeatures } from '../src/chatIntentFeatures.js';

const examples = JSON.parse(readFileSync(new URL('./chat-intent-examples.json', import.meta.url), 'utf8'));
const customerExamples = JSON.parse(readFileSync(new URL('./chat-customer-examples.json', import.meta.url), 'utf8'));
const followupExamples = JSON.parse(readFileSync(new URL('./chat-followup-examples.json', import.meta.url), 'utf8'));
const secondFollowupExamples = JSON.parse(readFileSync(new URL('./chat-followup-2-examples.json', import.meta.url), 'utf8'));
const additionalFollowupExamples = JSON.parse(readFileSync(new URL('./chat-followup-3-to-5-examples.json', import.meta.url), 'utf8'));
// The customer set includes related follow-ups and translated versions of the
// same situations. Give each less weight so repeated phrasing does not dominate.
const originalWeight = 5;
const followupWeight = 3;
const data = Object.entries(examples).map(([intent, rows]) => [intent, [
  ...rows.map((text) => ({ text, weight: originalWeight })),
  ...customerExamples[intent].map((text) => ({ text, weight: 1 })),
  ...[followupExamples, secondFollowupExamples, additionalFollowupExamples]
    .flatMap((batch) => batch[intent].map((text) => ({ text, weight: followupWeight }))),
].map((row) => ({ ...row, features: intentFeatures(row.text) }))]);
const weightedFrequency = new Map();
const size = data.reduce((sum, [, rows]) => sum + rows.length, 0);
const weightedSize = data.flatMap(([, rows]) => rows).reduce((sum, row) => sum + row.weight, 0);
for (const [, rows] of data) {
  for (const row of rows) {
    for (const feature of row.features) {
      weightedFrequency.set(feature, (weightedFrequency.get(feature) ?? 0) + row.weight);
    }
  }
}
const weights = Object.fromEntries([...weightedFrequency].filter(([, count]) => count >= 2 * originalWeight).sort()
  .map(([feature, count]) => [feature, Math.log((weightedSize + originalWeight) / (count + originalWeight)) + 1]));

function trainCentroids(group) {
  return Object.fromEntries(group.map(([intent, rows]) => {
    const center = new Map();
    for (const row of rows) {
      for (const feature of row.features) {
        const weight = weights[feature];
        if (weight) center.set(feature, (center.get(feature) ?? 0) + weight * row.weight);
      }
    }
    const norm = Math.hypot(...center.values());
    return [intent, Object.fromEntries([...center].sort().map(([key, value]) => [key, Number((value / norm).toFixed(5))]))];
  }));
}
const centroids = Object.fromEntries(['latin', 'devanagari'].map((script) => {
  const group = data.map(([intent, rows]) => [
    intent, rows.filter(({ text }) => /\p{Script=Devanagari}/u.test(text) === (script === 'devanagari')),
  ]);
  return [script, trainCentroids(group)];
}));
for (const key of Object.keys(weights)) weights[key] = Number(weights[key].toFixed(5));

const model = { weights, centroids };
writeFileSync(new URL('../src/chatIntentModel.json', import.meta.url), JSON.stringify(model) + '\n');
console.log('Trained ' + data.length + ' intents from ' + size + ' labelled examples.');
