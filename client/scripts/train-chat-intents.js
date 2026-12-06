import { readFileSync, writeFileSync } from 'node:fs';
import { intentFeatures } from '../src/chatIntentFeatures.js';

const examples = JSON.parse(readFileSync(new URL('./chat-intent-examples.json', import.meta.url), 'utf8'));
const data = Object.entries(examples).map(([intent, rows]) => [intent, rows.map(intentFeatures)]);
const frequency = new Map();
const size = data.reduce((sum, [, rows]) => sum + rows.length, 0);
for (const [, rows] of data) {
  for (const row of rows) for (const feature of row) frequency.set(feature, (frequency.get(feature) ?? 0) + 1);
}
const weights = Object.fromEntries([...frequency].filter(([, count]) => count >= 2).sort()
  .map(([feature, count]) => [feature, Math.log((size + 1) / (count + 1)) + 1]));

function trainCentroids(group) {
  return Object.fromEntries(group.map(([intent, rows]) => {
    const center = new Map();
    for (const row of rows) {
      for (const feature of row) {
        const weight = weights[feature];
        if (weight) center.set(feature, (center.get(feature) ?? 0) + weight);
      }
    }
    const norm = Math.hypot(...center.values());
    return [intent, Object.fromEntries([...center].sort().map(([key, value]) => [key, Number((value / norm).toFixed(5))]))];
  }));
}
const centroids = Object.fromEntries(['latin', 'devanagari'].map((script) => {
  const group = Object.entries(examples).map(([intent, rows]) => [
    intent, rows.filter((text) => /\p{Script=Devanagari}/u.test(text) === (script === 'devanagari')).map(intentFeatures),
  ]);
  return [script, trainCentroids(group)];
}));
for (const key of Object.keys(weights)) weights[key] = Number(weights[key].toFixed(5));

const model = { weights, centroids };
writeFileSync(new URL('../src/chatIntentModel.json', import.meta.url), JSON.stringify(model) + '\n');
console.log('Trained ' + data.length + ' intents from ' + size + ' labelled examples.');
