import { useEffect, useMemo, useRef, useState } from 'react';
import { eligibilityText, schemeScopeKey } from './eligibilityContent';
import {
  basicQuestions, entryTitle, extraQuestions, matcherInputs, narrowingCategories, questionLabel,
  questionReviewKey, remainingQuestions, replayAnswers, runningMatches, unansweredResults,
} from './questionnaire';
import { schemeQuestionSources } from './schemeQuestionSources';
import EligibilityResults from './EligibilityResults';
import RunningMatchCount from './RunningMatchCount';
import ReviewText from './ReviewText';
import TranslationNotice from './TranslationNotice';
import { useLang } from './useLang';

const options = ['yes', 'no', 'unknown'];

export default function EligibilityQuestionnaire({ entries, requestedScheme, onCheck, single = false,
  initialRecords = [], onSaveBasics, saving = false }) {
  const { lang, t } = useLang();
  const [records, setRecords] = useState(initialRecords);
  const [stage, setStage] = useState('core');
  const [stageStart, setStageStart] = useState(0);
  const [categories, setCategories] = useState([]);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState(initialRecords[0]?.value === 'skipped' ? '' : initialRecords[0]?.value ?? '');
  const [invalid, setInvalid] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const heading = useRef(null);
  const input = useRef(null);
  const submitError = useRef(null);
  const savedExtras = useRef([]);
  const core = useMemo(() => single ? [] : basicQuestions(entries), [entries, single]);
  const prefix = records.slice(0, index);
  const pending = single ? remainingQuestions(entries, prefix, true, requestedScheme)
    : stage === 'extra' ? extraQuestions(entries, prefix, categories, requestedScheme)
      : core.slice(index);
  const current = records[index] ?? pending[0];
  const followUpCategories = result ? narrowingCategories(entries, result.records) : [];
  const stepId = current?.id;
  const isNumber = ['age', 'minorAge'].includes(current?.key);
  const local = (key) => eligibilityText(lang, key);
  const number = (value) => new Intl.NumberFormat(lang).format(value);

  useEffect(() => {
    heading.current?.focus();
  }, [stepId, index, result, stage]);

  useEffect(() => {
    if (failed) submitError.current?.focus();
  }, [failed]);

  function visit(nextIndex, path) {
    setIndex(nextIndex);
    const saved = path[nextIndex]?.value;
    setDraft(saved === 'skipped' ? '' : saved ?? '');
    setInvalid(false);
    setFailed(false);
  }

  async function showResults(path, summary = preview, uncertain = false) {
    if (!path.length && single) return;
    if (stage === 'core' && savedExtras.current.length) {
      path = replayAnswers(entries, path, savedExtras.current, false, requestedScheme);
      summary = runningMatches(entries, path, requestedScheme,
        uncertain || ['skipped', 'unknown'].includes(path.at(-1)?.value) ? summary?.likely : undefined);
    }
    const inputs = matcherInputs(path);
    const answered = Object.keys(inputs.answers).length || Object.keys(inputs.profile).length;
    const counts = single ? null : { ...(summary ?? runningMatches(entries, path, requestedScheme)), ready: true };
    setBusy(true);
    setFailed(false);
    try {
      const schemes = answered ? await onCheck(inputs) : unansweredResults(entries);
      setResult({ schemes, records: path, preview: counts, basic: path.every(({ id }) => core.some((question) => question.id === id)) });
      savedExtras.current = [];
      setStage('results');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function updatePreview(path, uncertain = false) {
    if (single) return null;
    const summary = runningMatches(entries, path, requestedScheme,
      uncertain ? preview?.likely ?? new Set() : undefined);
    setPreview(summary);
    return summary;
  }

  function advance(event, finish = false) {
    event.preventDefault();
    const value = isNumber && draft !== 'unknown' && draft !== '' ? Number(draft) : draft;
    if (value === '' && finish && index > 0) {
      const prefix = records.slice(0, index);
      setRecords(prefix);
      showResults(prefix, updatePreview(prefix, true), true);
      return;
    }
    if (value === '' || (typeof value === 'number' && (!Number.isInteger(value) || value < 0 || value > 120))) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    submitValue(value, finish);
  }

  function submitValue(value, finish = false) {
    const submitted = [...prefix, { ...current, value }];
    let path = [...submitted, ...records.slice(index + 1)];
    if (single) path = replayAnswers(entries, submitted, records.slice(index + 1), true, requestedScheme);
    if (stage === 'extra') {
      path = submitted;
      for (const record of records.slice(index + 1)) {
        if (extraQuestions(entries, path, categories, requestedScheme).some(({ id }) => id === record.id)) {
          path = [...path, record];
        }
      }
    }
    setRecords(path);
    const summary = updatePreview(path, value === 'unknown' || value === 'skipped');
    const hasMore = path[index + 1] || (single ? remainingQuestions(entries, path, true, requestedScheme).length
      : stage === 'extra' ? extraQuestions(entries, path, categories, requestedScheme).length
        : path.length < core.length);
    if (finish || (single && !hasMore)) {
      showResults(path, summary, value === 'unknown' || value === 'skipped');
      return;
    }
    visit(index + 1, path);
  }

  function editAnswers() {
    const original = result.records;
    // Core and follow-up answers stay in memory while editing the basics.
    const basic = single ? original : original.filter(({ id }) => core.some((question) => question.id === id));
    savedExtras.current = single ? [] : original.filter((record) => !basic.includes(record));
    setStage('core');
    setStageStart(0);
    setResult(null);
    setRecords(basic);
    if (!single) updatePreview(basic);
    visit(0, basic);
  }

  if (stage === 'choose') return (
    <section className="card eligibility-wizard" aria-labelledby="question-heading">
      <ReviewText as="h2" ref={heading} id="question-heading" tabIndex={-1} reviewKey="chooseMatchCategories" />
      <ReviewText as="p" reviewKey="chooseMatchCategoriesHint" />
      <TranslationNotice />
      <div className="form">
        {followUpCategories.map((category) => (
          <label className="wizard-unknown" key={category}>
            <input type="checkbox" checked={categories.includes(category)} onChange={(event) => {
              setCategories(event.target.checked ? [...categories, category] : categories.filter((item) => item !== category));
            }} />
            {t(category)}
          </label>
        ))}
      </div>
      <div className="wizard-actions">
        <button type="button" onClick={() => {
          setStageStart(records.length);
          visit(records.length, records);
          setResult(null);
          setStage('extra');
        }} disabled={!categories.length}><ReviewText reviewKey="reviewMoreQuestions" /></button>
        <button className="secondary-action" type="button" onClick={() => setStage('results')}>{t('showMatches')}</button>
      </div>
    </section>
  );

  if (result) {
    const basicAnswers = Object.fromEntries(result.records.filter(({ id }) => core.some((question) => question.id === id))
      .map(({ id, value }) => [id, value]));
    const saveAction = onSaveBasics && Object.keys(basicAnswers).length > 0
      ? <button type="button" className="secondary-action" disabled={saving} onClick={() => onSaveBasics(basicAnswers)}>
          <ReviewText reviewKey="saveBasicAnswers" />
        </button>
      : null;
    return <EligibilityResults data={result} entries={entries} heading={heading} single={single} onEdit={editAnswers}
      saveAction={saveAction}
      onNarrow={followUpCategories.length ? () => {
        setRecords(result.records);
        setCategories([]);
        setStage('choose');
      } : undefined} />;
  }
  if (!current) return single ? null : (
    <section className="card eligibility-wizard" aria-labelledby="question-heading">
      <ReviewText as="h2" ref={heading} id="question-heading" tabIndex={-1} reviewKey="basicMatchesReady" />
      {failed && <p className="alert" ref={submitError} tabIndex={-1}>{t('matchFailed')}</p>}
      <div className="wizard-actions">
        {index > stageStart && <button className="secondary-action" type="button" onClick={() => visit(index - 1, records)}>
          {t('previousQuestion')}
        </button>}
        <button type="button" disabled={busy} onClick={() => showResults(records)}>{t('showMatches')}</button>
      </div>
    </section>
  );

  const question = questionLabel(current.entry, current.key);
  const scope = schemeScopeKey(current.entry.slug);
  const step = index - stageStart + 1;
  const total = step - 1 + pending.length;
  const last = pending.length === 1;
  const progress = t('questionProgress').replace('{current}', number(index + 1)).replace('{total}', number(total));
  const sourceUrl = schemeQuestionSources[current.entry.slug] ?? current.entry.sourceUrl;
  const isShared = !single && ['age', 'citizen', 'savings', 'autoDebit', 'minorAge'].includes(current.key)
    && current.group === 'profile';

  return (
    <form className="card eligibility-wizard" noValidate onSubmit={(event) => advance(event, !single && last)}>
      {single ? <p id="question-progress" className="wizard-progress-label">{progress}</p>
        : <ReviewText as="p" id="question-progress" className="wizard-progress-label"
          reviewKey={stage === 'extra' ? 'extraQuestionsProgress' : 'basicQuestionsProgress'}
          values={{ current: number(step), total: number(total) }} />}
      <progress aria-labelledby="question-progress" max={total} value={step} />
      <p className="wizard-context">{isShared ? t('profileDetails') : entryTitle(current.entry, lang)}</p>
      <TranslationNotice />
      <ReviewText as="h2" ref={heading} tabIndex={-1} id="question-heading" aria-describedby="question-progress"
        reviewKey={questionReviewKey(current.entry, current.key)} source={question} />
      {scope && <ReviewText as="p" className="status" reviewKey={scope} />}
      {!isShared && sourceUrl && (
        <p><a href={sourceUrl} target="_blank" rel="noreferrer">{local('official')}</a></p>
      )}
      <fieldset className="form eligibility-form" disabled={busy}>
        {isNumber ? (
          <>
            <input ref={input} type="number" min="0" max="120" step="1" inputMode="numeric"
              aria-labelledby="question-heading" aria-invalid={invalid || undefined}
              aria-describedby={invalid ? 'question-error' : undefined}
              disabled={draft === 'unknown'} value={draft === 'unknown' ? '' : draft}
              onChange={(event) => { setDraft(event.target.value); setInvalid(false); setFailed(false); }} />
            <label className="wizard-unknown">
              <input type="checkbox" checked={draft === 'unknown'} onChange={(event) => {
                setDraft(event.target.checked ? 'unknown' : '');
                setInvalid(false);
                setFailed(false);
              }} />
              {local('unknown')}
            </label>
          </>
        ) : (
          <select ref={input} aria-labelledby="question-heading" aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'question-error' : undefined}
            value={draft} onChange={(event) => { setDraft(event.target.value); setInvalid(false); setFailed(false); }}>
            <option value="">{local('select')}</option>
            {options.map((option) => <option key={option} value={option}>{local(option)}</option>)}
          </select>
        )}
        {invalid && <p className="alert" role="alert" id="question-error">
          {isNumber ? <ReviewText reviewKey="ageRequired" /> : local('answerRequired')}
        </p>}
        {failed && <p className="alert" ref={submitError} tabIndex={-1}>{single ? local('failed') : t('matchFailed')}</p>}
        <div className="wizard-actions">
          {index > stageStart && <button className="secondary-action" type="button" onClick={() => visit(index - 1, records)}>{t('previousQuestion')}</button>}
          <button type="submit">{busy ? t('loading') : last ? t(single ? 'eligibility' : 'showMatches') : t('nextQuestion')}</button>
          {!single && <button className="secondary-action" type="button" onClick={() => submitValue('skipped')}>
            {t('skipQuestion')}
          </button>}
          {!single && !last && (stage === 'extra' || index > 0 || draft !== '') && (
            <button className="secondary-action" type="button" onClick={(event) => advance(event, true)}>{t('showMatches')}</button>
          )}
        </div>
      </fieldset>
      {!single && <RunningMatchCount preview={preview && { ...preview, ready: stage === 'extra' }} />}
    </form>
  );
}
