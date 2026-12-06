import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import ApplicationDirections from '../ApplicationDirections';
import SchemeBanner from '../SchemeBanner';
import ReviewText from '../ReviewText';
import TranslationNotice from '../TranslationNotice';
import LoadingState from '../LoadingState';
import { schemeQuestions } from '../eligibilityContent';
import { getText } from '../locales';
import { useLang } from '../useLang';
import { localizedScheme, schemePath, stateLabel } from '../schemeText';

const verificationMessages = {
  list: 'verifyOfficialList',
  local: 'verifyLocally',
  'list-and-local': 'verifyListAndLocally',
};

export default function SchemeDetails() {
  const { id } = useParams();
  return <SchemeDetailsContent key={id} id={id} />;
}

function SchemeDetailsContent({ id }) {
  const { t, lang } = useLang();
  const [scheme, setScheme] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const article = useRef(null);
  const hasForm = scheme && Object.hasOwn(schemeQuestions, scheme.slug);
  const hasProfile = scheme?.eligibilityMode === 'profile';
  const publicAccess = scheme?.eligibilityMode === 'public';
  const applicationUrl = scheme?.application?.online && /^https?:\/\//i.test(scheme.application.url ?? '')
    ? scheme.application.url
    : null;
  const verifiedAt = scheme?.lastVerifiedAt ? new Date(scheme.lastVerifiedAt) : null;
  const verifiedDate = verifiedAt && Number.isFinite(verifiedAt.getTime()) ? verifiedAt : null;
  const verificationMessage = verificationMessages[scheme?.verificationKind];

  useEffect(() => {
    let active = true;
    api(`/api/schemes/${encodeURIComponent(id)}`).then((data) => {
      if (active) setScheme(data);
    }).catch((failure) => {
      if (active) setError([400, 404].includes(failure.status) ? 'schemeMissing' : 'loadFailed');
    });
    return () => { active = false; };
  }, [id, attempt]);

  useEffect(() => {
    if (!scheme) return;
    const initialTags = [...document.head.querySelectorAll('[data-server-scheme-metadata]')];
    initialTags.forEach((node) => node.remove());
    const appName = getText(lang, 'appName');
    const title = localizedScheme(scheme, 'title', lang) + ' | ' + appName;
    const description = localizedScheme(scheme, 'summary', 'en');
    const canonicalUrl = new URL(schemePath(scheme), window.location.origin).href;
    const image = article.current?.querySelector('.scheme-banner img')?.src;
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = canonicalUrl;
    const metadata = [
      ['name', 'description', description],
      ['property', 'og:type', 'website'],
      ['property', 'og:title', title],
      ['property', 'og:description', description],
      ['property', 'og:url', canonicalUrl],
      ['property', 'og:image', image],
    ];
    const nodes = metadata.filter(([, , content]) => content).map(([attribute, key, content]) => {
      const meta = document.createElement('meta');
      meta.setAttribute(attribute, key);
      meta.content = content;
      meta.dataset.schemeMetadata = '';
      return meta;
    });
    const originalDescription = document.head.querySelector('meta[name="description"]:not([data-scheme-metadata])');
    const originalContent = originalDescription?.getAttribute('content');
    if (originalDescription) originalDescription.content = description;
    const ownedNodes = nodes.filter((node) => !originalDescription || node.name !== 'description');
    document.title = title;
    document.head.append(canonical, ...ownedNodes);
    return () => {
      canonical.remove();
      ownedNodes.forEach((node) => node.remove());
      if (originalDescription) originalDescription.setAttribute('content', originalContent ?? '');
      document.title = appName;
    };
  }, [scheme, lang]);

  return (
    <main className="page scheme-page">
      <p className="back-link"><Link to="/schemes">{t('backToSchemes')}</Link></p>
      {error && <div className="alert feedback" role="alert">
        <p>{t(error)}</p>
        {error === 'loadFailed' ? <button type="button" onClick={() => {
          setError(null);
          setAttempt((value) => value + 1);
        }}>{t('retry')}</button> : <Link className="secondary-action" to="/schemes">{t('browse')}</Link>}
      </div>}
      {!error && !scheme && <LoadingState variant="detail" />}
      {scheme && (
        <article className="scheme-detail" data-category={scheme.category} ref={article}>
          <div className="scheme-overview">
            <div className="scheme-heading">
              <p className="meta">
                <span>{t(scheme.category)}</span>
                {scheme.state && <span>{stateLabel(scheme.state, t)}</span>}
              </p>
              <h1>{localizedScheme(scheme, 'title', lang)}</h1>
              <TranslationNotice />
              <ReviewText as="p" reviewKey={'summary.' + scheme.slug} source={localizedScheme(scheme, 'summary', 'en')} />
              <div className="scheme-actions">
                {hasForm && <Link className="primary-action" to={`/eligibility?scheme=${encodeURIComponent(scheme.slug)}`}><ReviewText reviewKey="checkThisScheme" /></Link>}
                {hasProfile && <Link className="primary-action" to={`/my-schemes?scheme=${encodeURIComponent(scheme.slug)}`}><ReviewText reviewKey="checkThisScheme" /></Link>}
                {applicationUrl ? (
                  <a href={applicationUrl} target="_blank" rel="noreferrer">{t('openOfficialPortal')}</a>
                ) : /^(https?:\/\/)/i.test(scheme.sourceUrl ?? '') && (
                  <a href={scheme.sourceUrl} target="_blank" rel="noreferrer">
                    {t(hasForm || hasProfile || publicAccess ? 'officialScheme' : 'officialCheck')}
                  </a>
                )}
              </div>
              <p className="scheme-verification">
                {verifiedDate && <>{t('lastVerified')}{' · '}</>}
                {verifiedDate
                  ? <time dateTime={verifiedDate.toISOString().slice(0, 10)}>
                    {new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' }).format(verifiedDate)}
                  </time>
                  : <ReviewText reviewKey="pendingSourceReview" />}
              </p>
            </div>
            <SchemeBanner slug={scheme.slug} category={scheme.category} featured disabled={scheme.bannerDisabled} />
          </div>
          <div className="scheme-body">
            <div className="scheme-sections">
              {(verificationMessage || scheme.eligibilityRequirements?.length > 0) && (
                <div className="scheme-criteria">
                  {verificationMessage && <p className="verification-note">
                    <ReviewText as="strong" reviewKey={verificationMessage} />
                  </p>}
                  {scheme.eligibilityRequirements?.length > 0 && (
                    <section aria-labelledby="scheme-requirements">
                      <h2 id="scheme-requirements">{t('eligibilityRequirements')}</h2>
                      <ul lang="en" dir="ltr">{scheme.eligibilityRequirements.map((requirement, index) => (
                        <li key={index}><ReviewText reviewKey={'criterion.' + scheme.slug + '.' + index} source={requirement.en} /></li>
                      ))}</ul>
                      {/^https:\/\//i.test(scheme.eligibilitySourceUrl ?? '') && (
                        <p><a href={scheme.eligibilitySourceUrl} target="_blank" rel="noreferrer">{t('eligibilitySource')}</a></p>
                      )}
                    </section>
                  )}
                </div>
              )}
              <div className="scheme-next">
                <section aria-labelledby="scheme-documents">
                  <ReviewText as="h2" id="scheme-documents" reviewKey="schemeDocumentsHeading" />
                  {scheme.documents ? <>
                    {scheme.documents.scope && <ReviewText as="p" reviewKey={'document.' + scheme.slug + '.scope'} source={scheme.documents.scope} />}
                    <ul lang="en" dir="ltr">{scheme.documents.items.map((item, index) => (
                      <li key={item}><ReviewText reviewKey={'document.' + scheme.slug + '.' + index} source={item} /></li>
                    ))}</ul>
                    <p><a href={scheme.documents.sourceUrl} target="_blank" rel="noreferrer">{t('documentSource')}</a></p>
                  </> : <ReviewText as="p" reviewKey="documentFallback" />}
                </section>
                {(publicAccess || scheme.application?.online || scheme.application?.visit) && (
                  <section aria-labelledby="scheme-application">
                    <ReviewText as="h2" id="scheme-application" reviewKey="applicationPageHeading" />
                    {publicAccess && <ReviewText as="p" reviewKey="publicSchemeAccess" />}
                    <ApplicationDirections application={scheme.application} slug={scheme.slug} showHeading={false} showOnlineLink={!applicationUrl} />
                    {applicationUrl && /^https?:\/\//i.test(scheme.sourceUrl ?? '') && (
                      <p><a href={scheme.sourceUrl} target="_blank" rel="noreferrer">{t('officialScheme')}</a></p>
                    )}
                  </section>
                )}
              </div>
            </div>
            <aside className="scheme-help">
              <h2>{t('schemeChat')}</h2>
              <Link to="/scheme-chat" state={{ schemeExample: localizedScheme(scheme, 'title', lang) }}>
                {t('helpApply')} <span className="direction-arrow" aria-hidden="true">→</span>
              </Link>
            </aside>
          </div>
          <ReviewText as="p" className="disclaimer" reviewKey="disclaimer" />
        </article>
      )}
    </main>
  );
}
