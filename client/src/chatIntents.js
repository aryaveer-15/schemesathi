import model from './chatIntentModel.json' with { type: 'json' };
import { intentFeatures } from './chatIntentFeatures.js';

export function predictChatIntent(text) {
  const features = [...intentFeatures(text)].filter((feature) => Object.hasOwn(model.weights, feature));
  if (features.length < 6) return null;
  const length = Math.hypot(...features.map((key) => model.weights[key]));
  const script = /\p{Script=Devanagari}/u.test(text) ? 'devanagari' : 'latin';
  const scores = Object.entries(model.centroids[script]).map(([intent, vector]) => ({
    intent,
    score: features.reduce((sum, key) => sum + model.weights[key] * (vector[key] ?? 0), 0) / length,
  })).sort((a, b) => b.score - a.score);
  const [best, second] = scores;
  return best.intent !== 'other' && best.score >= 0.145 && best.score - second.score >= 0.05 ? best.intent : null;
}
