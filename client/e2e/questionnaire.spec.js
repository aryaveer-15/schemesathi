import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { dictionaries, languages } from '../src/locales/index.js';

const require = createRequire(import.meta.url);
const legacy = require('../../server/legacyEligibilityChecks.js');
const { questionnaire } = require('../../server/questionnaire.js');
const { evaluateLegacy, evaluateProfile } = require('../src/eligibilityMatcher.mjs');

test('360px questionnaire supports keyboard navigation, editing and pruning without persisting answers', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const slug = 'pm-ujjwala-yojana';
  const sourceUrl = legacy[slug].sourceUrl;
  const heading = 'Is the applicant a woman aged 18 or older?';
  const called = [];
  const requests = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'fetch') requests.push([request.method(), new URL(request.url()).pathname, request.postData()]);
  });
  await page.route(`**/api/eligibility/${slug}`, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: legacy[slug] });
    const body = route.request().postDataJSON();
    called.push(body);
    return route.fulfill({ json: { ...evaluateLegacy(body.answers, legacy[slug]), sourceUrl } });
  });
  await page.goto(`/eligibility?scheme=${slug}`);
  const question = page.getByRole('heading', { name: heading });
  await expect(question).toBeFocused();
  const before = await page.evaluate(() => ({
    local: JSON.stringify(localStorage), session: JSON.stringify(sessionStorage),
  }));
  const cookies = await context.cookies();
  await expect(page.getByRole('progressbar', { name: 'Question 1 of up to 3' })).toHaveAttribute('value', '1');
  await expect(page.locator('form select')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByLabel(heading).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const lpg = page.getByRole('heading', { name: /already have an LPG connection/ });
  await expect(lpg).toBeFocused();
  await page.getByLabel(/already have an LPG connection/).selectOption('no');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(lpg).toBeFocused();
  await expect(page.getByLabel(/already have an LPG connection/)).toHaveValue('no');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByLabel(heading).selectOption('no');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Eligibility results' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Not matched' })).toBeVisible();
  await expect(page.getByText('Requirement not met. Expected answer · Yes.')).toBeVisible();
  expect(called).toEqual([{ answers: { adultWoman: 'no' }, partial: true }]);

  await page.getByRole('button', { name: 'Edit answers' }).click();
  await page.getByLabel(heading).selectOption('yes');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByLabel(/already have an LPG connection/)).toHaveValue('');
  await page.getByLabel(/already have an LPG connection/).selectOption('unknown');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/official deprivation declaration/).selectOption('yes');
  await page.getByRole('button', { name: 'Check eligibility' }).click();
  await expect(page.getByRole('heading', { name: 'Possible matches, needs verification' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Likely matches' })).toHaveCount(0);
  await expect(page.locator('li').filter({ hasText: /already have an LPG connection/ })).toContainText('Not sure.');
  expect(called[1]).toEqual({ answers: { adultWoman: 'yes', lpg: 'unknown', deprivation: 'yes' } });
  expect(requests.filter(([, , body]) => body)).toEqual(called.map((body) =>
    ['POST', `/api/eligibility/${slug}`, JSON.stringify(body)]));

  await page.getByRole('button', { name: 'Share as text' }).click();
  await expect(page.getByRole('textbox', { name: /scheme names and official links/ }))
    .toHaveValue(`Pradhan Mantri Ujjwala Yojana\n${sourceUrl}`);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('textbox', { name: /scheme names and official links/ })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Pradhan Mantri Ujjwala Yojana' })).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  expect(await page.evaluate(() => ({
    local: JSON.stringify(localStorage), session: JSON.stringify(sessionStorage),
  }))).toEqual(before);
  expect(await context.cookies()).toEqual(cookies);
  expect(new URL(page.url()).search).toBe(`?scheme=${slug}`);
  await page.reload();
  await expect(page.getByLabel(heading)).toHaveValue('');
});

test('basic answers can be saved, restored after sign-in, and deleted', async ({ page }) => {
  const entries = questionnaire.filter(({ slug }) => slug === 'pmjdy');
  let signedIn = true;
  let saved = {};
  const user = { id: 'fixture', name: 'Demo resident' };
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: signedIn ? user : null } }));
  await page.route('**/api/auth/logout', route => {
    signedIn = false;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/auth/login', route => {
    signedIn = true;
    return route.fulfill({ json: { user } });
  });
  await page.route('**/api/eligibility/questionnaire', route => route.fulfill({ json: entries }));
  await page.route('**/api/eligibility/matches', route => route.fulfill({
    json: { results: entries.map(({ slug, criteria }) => ({
      slug, ...evaluateProfile(route.request().postDataJSON().profile, criteria),
    })) },
  }));
  await page.route('**/api/eligibility/saved-basics', route => {
    switch (route.request().method()) {
      case 'GET': return route.fulfill({ json: { answers: saved } });
      case 'PUT': saved = route.request().postDataJSON(); break;
      case 'DELETE': saved = {}; break;
    }
    return route.fulfill({ status: 204 });
  });
  await page.goto('/my-schemes');
  await page.getByRole('spinbutton').fill('32');
  await page.getByRole('button', { name: 'Show my matches' }).click();
  expect(saved).toEqual({});
  await page.getByRole('button', { name: 'Save basic answers to my account' }).click();
  await expect(page.getByText('Basic answers saved to your account.')).toBeVisible();
  expect(saved).toEqual({ 'profile:age': 32 });
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('main').getByRole('button', { name: 'Log in' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('resident@example.test');
  await page.getByLabel('Password', { exact: true }).fill('fixture-password');
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click();
  await page.goto('/my-schemes');
  await expect(page.getByRole('spinbutton')).toHaveValue('32');
  await page.getByRole('button', { name: 'Delete saved basic answers' }).click();
  await expect(page.getByText('Saved basic answers deleted.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('spinbutton')).toHaveValue('');
});

test('numeric uncertainty reaches only the matcher and keeps public access separate', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const entries = questionnaire.filter(({ slug }) => ['pmjdy', 'jan-aushadhi'].includes(slug));
  const writes = [];
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: { user: { name: 'Test resident' } } }));
  await page.route('**/api/eligibility/questionnaire', (route) => route.fulfill({ json: entries }));
  await page.route('**/api/eligibility/matches', (route) => {
    const { answers, profile } = route.request().postDataJSON();
    writes.push({ answers, profile });
    expect(new URL(route.request().url()).search).toBe('');
    return route.fulfill({ json: { results: entries.map(({ slug, criteria, sourceUrl }) => ({
      slug, sourceUrl, ...evaluateProfile(profile, criteria),
      ...(slug === 'pmjdy' && profile.age !== 'unknown' && { nextSteps: { visit: 'Ask at a Bank Mitra outlet.' } }),
    })) } });
  });
  await page.goto('/my-schemes');
  await page.getByRole('checkbox', { name: 'Not sure' }).check();
  await page.getByRole('button', { name: 'Show my matches' }).click();
  await expect(page.getByText(/bank account of your own/)).toBeVisible();
  await page.getByRole('button', { name: 'Narrow down my matches' }).click();
  await page.getByRole('checkbox', { name: dictionaries.en[entries.find(({ slug }) => slug === 'pmjdy').category] }).check();
  await page.getByRole('button', { name: 'Start extra questions' }).click();
  await page.getByLabel(/bank account of your own/).selectOption('no');
  await page.getByRole('button', { name: 'Show my matches' }).click();
  await expect(page.getByRole('heading', { name: 'Open to the public' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Likely matches' })).toHaveCount(0);
  await expect(page.getByText('Age in completed years')).toBeVisible();
  expect(writes).toEqual([
    { answers: {}, profile: { age: 'unknown' } },
    { answers: {}, profile: { age: 'unknown', bankAccount: 'no' } },
  ]);
  await page.getByRole('button', { name: 'Edit answers' }).click();
  await page.getByRole('checkbox', { name: 'Not sure' }).uncheck();
  await page.getByLabel('Age in completed years').fill('22');
  await page.getByRole('button', { name: 'Show my matches' }).click();
  await expect(page.getByText('Check the official page for required documents')).toBeVisible();
  await expect(page.getByText('Ask at a Bank Mitra outlet.')).toBeVisible();
  expect(writes[2]).toEqual({ answers: {}, profile: { age: 22, bankAccount: 'no' } });
});

for (const { code, direction } of languages) {
  test(code + ' running count fits at 360 px and updates only on submission', async ({ page, context }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.addInitScript((lang) => localStorage.setItem('schemesathi.language', lang), code);
    await page.route('**/api/auth/session', (route) => route.fulfill({ json: { user: { name: 'Test resident' } } }));
    const plan = questionnaire.filter(({ slug }) => ['pmjjby', 'pm-surya-ghar'].includes(slug));
    await page.route('**/api/eligibility/questionnaire', (route) => route.fulfill({ json: plan }));
    await page.route('**/api/eligibility/matches', (route) => {
      const { profile } = route.request().postDataJSON();
      return route.fulfill({ json: { results: plan.map(({ slug, criteria }) => ({ slug, ...evaluateProfile(profile, criteria) })) } });
    });
    const writes = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET') writes.push(request.url());
    });
    await page.goto('/my-schemes');
    const panel = page.locator('.running-match-count');
    const live = page.locator('main [role="status"][aria-atomic="true"]');
    const next = page.getByRole('button', { name: dictionaries[code].nextQuestion });
    const digits = (value) => new Intl.NumberFormat(code).format(value);
    const expected = (likely, possible) =>
      'Match preview. Likely matches: ' + digits(likely) + '. Possible, needs checking: ' + digits(possible) + '.';
    const before = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]));
    const initialCookies = await context.cookies();
    await expect(page.locator('html')).toHaveAttribute('dir', direction ?? 'ltr');
    await expect(panel).toBeHidden();
    await expect(page.locator('#question-progress')).toHaveText('Basic questions, step ' + digits(1) + ' of ' + digits(4));
    await expect(live).toBeEmpty();
    await page.getByRole('spinbutton').fill('32');
    await next.click();
    await page.locator('.eligibility-form select').selectOption('yes');
    await next.click();
    await page.locator('.eligibility-form select').selectOption('yes');
    await next.click();
    await expect(panel).toBeHidden();
    const reserved = (await panel.boundingBox()).height;
    const show = page.getByRole('button', { name: dictionaries[code].showMatches, exact: true });
    await page.locator('.eligibility-form select').selectOption('unknown');
    await expect(live).toBeEmpty();
    expect(writes).toEqual([]);
    await show.click();
    await expect(panel).toBeVisible();
    await expect(live).toHaveText(expected(0, 2));
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.getByRole('button', { name: 'Narrow down my matches' }).click();
    await expect(page.getByRole('checkbox', { name: dictionaries[code].energy })).toBeVisible();
    await page.getByRole('checkbox', { name: dictionaries[code].energy }).check();
    await page.getByRole('button', { name: 'Start extra questions' }).click();
    await expect(page.locator('#question-progress')).toHaveText('Extra question ' + digits(1) + ' of ' + digits(3));
    expect((await panel.boundingBox()).height).toBe(reserved);
    await page.locator('.eligibility-form select').selectOption('yes');
    await expect(live).toHaveText(expected(0, 2));
    await next.click();
    await expect(live).toHaveText(expected(0, 2));
    expect((await panel.boundingBox()).height).toBe(reserved);
    await page.getByRole('button', { name: dictionaries[code].previousQuestion }).click();
    await expect(page.locator('.eligibility-form select')).toHaveValue('yes');
    expect(writes).toHaveLength(1);
    await show.click();
    await page.getByRole('button', { name: dictionaries[code].editAnswers }).click();
    await next.click();
    await next.click();
    await next.click();
    await page.locator('.eligibility-form select').selectOption('yes');
    await show.click();
    await expect(live).toHaveText(expected(1, 1));
    const after = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]));
    expect(after).toBe(before);
    expect(writes).toHaveLength(3);
    expect(await context.cookies()).toEqual(initialCookies);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
}

test('full catalogue offers ten basics and skipped answers remain unresolved', async ({ page }) => {
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: { user: { name: 'Test resident' } } }));
  await page.route('**/api/eligibility/questionnaire', (route) => route.fulfill({ json: questionnaire }));
  const submissions = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') submissions.push(request.url());
  });
  await page.goto('/my-schemes');
  for (let step = 1; step <= 10; step++) {
    await expect(page.getByRole('progressbar', { name: 'Basic questions, step ' + step + ' of 10' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip this question' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Ready to see your matches' })).toBeFocused();
  expect(submissions).toEqual([]);
  await page.getByRole('button', { name: 'Show my matches' }).click();
  await expect(page.locator('.running-match-count dd').first()).toHaveText('0');
  await expect(page.getByRole('heading', { name: 'Likely matches' })).toHaveCount(0);
  expect(submissions).toEqual([]);
  const group = page.locator('[data-result=review]');
  const scheme = group.getByRole('article').filter({ has: page.getByRole('heading', { name: /Atal Pension Yojana/ }) });
  await scheme.getByText('Why this result?').click();
  await expect(scheme.getByText(dictionaries.en.pensionAge)).toBeVisible();
});
