import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import EligibilityQuestionnaire from '../EligibilityQuestionnaire';
import LoadingState from '../LoadingState';
import ReviewText from '../ReviewText';
import { basicQuestions } from '../questionnaire';
import { useAuth } from '../useAuth';
import { useLang } from '../useLang';

export default function FindSchemes({ authenticated }) {
  const { expireSession } = useAuth();
  const { t } = useLang();
  const [search] = useSearchParams();
  const requestedScheme = search.get('scheme');
  const [entries, setEntries] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState({});
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');

  useEffect(() => {
    if (!authenticated) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([
      api('/api/eligibility/questionnaire', options),
      api('/api/eligibility/saved-basics', options).catch(() => null),
    ]).then(([data, stored]) => {
      if (!Array.isArray(data) || !data.length) throw new Error('Questionnaire unavailable');
      if (!controller.signal.aborted) {
        setSaved(stored?.answers ?? {});
        setEntries(data);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, authenticated]);

  async function check(inputs) {
    try {
      const { results } = await api('/api/eligibility/matches', { method: 'POST', body: inputs });
      return results;
    } catch (error) {
      if (error.status === 401) expireSession();
      throw error;
    }
  }

  async function changeSaved(method, answers) {
    setSaving(true);
    setSaveStatus('');
    try {
      await api('/api/eligibility/saved-basics', { method, body: answers });
      setSaved(answers ?? {});
      if (method === 'DELETE') setVersion((value) => value + 1);
      setSaveStatus(answers ? 'basicAnswersSaved' : 'basicAnswersDeleted');
    } catch (error) {
      if (error.status === 401) expireSession();
      setSaveStatus('basicAnswersSaveFailed');
    } finally {
      setSaving(false);
    }
  }

  if (failed) {
    return <div className="alert feedback" role="alert"><p>{t('extraChecksFailed')}</p>
      <button type="button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>{t('retry')}</button>
    </div>;
  }
  if (!authenticated || !entries) return <LoadingState variant="questionnaire" />;
  const initialRecords = [];
  for (const question of basicQuestions(entries)) {
    if (!Object.hasOwn(saved, question.id)) break;
    initialRecords.push({ ...question, value: saved[question.id] });
  }
  return <div className="questionnaire-content">
    {Object.keys(saved).length > 0 && <button type="button" className="secondary-action" disabled={saving}
      onClick={() => changeSaved('DELETE')}>
      <ReviewText reviewKey="deleteBasicAnswers" />
    </button>}
    {saveStatus && <ReviewText as="p" role="status" reviewKey={saveStatus} />}
    <EligibilityQuestionnaire key={JSON.stringify([requestedScheme, version])}
      entries={entries} requestedScheme={requestedScheme} onCheck={check} initialRecords={initialRecords}
      onSaveBasics={(answers) => changeSaved('PUT', answers)} saving={saving} />
  </div>;
}
