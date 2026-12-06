import { Link } from 'react-router-dom';
import FindSchemesLink from '../FindSchemesLink';
import { useLang } from '../useLang';

const topics = [
  ['education', '✎'], ['agriculture', '☀'], ['health', '✚'],
  ['housing', '⌂'], ['employment', '⚒'], ['finance', '₹'],
];

export default function Home() {
  const { t } = useLang();

  return (
    <main className="page home-page">
      <div className="home-layout">
        <section className="home-intro" aria-labelledby="home-heading">
          <div className="home-copy">
            <h1 id="home-heading">{t('homeTitle')}</h1>
            <p>{t('guidedHomeIntro')}</p>
            <div className="home-actions">
              <FindSchemesLink className="primary-action">
                {t('findSchemes')} <span className="direction-arrow" aria-hidden="true">→</span>
              </FindSchemesLink>
              <Link className="home-browse" to="/schemes">{t('browse')}</Link>
            </div>
          </div>
          <div className="home-photo" aria-hidden="true" />
        </section>
        <section className="home-help" aria-labelledby="home-categories">
          <h2 id="home-categories">{t('browseByTopic')}</h2>
          <ul className="category-shortcuts">
            {topics.map(([category, icon]) => (
              <li key={category}><Link to={'/schemes?category=' + category}>
                <span aria-hidden="true">{icon}</span>{t(category)}
              </Link></li>
            ))}
          </ul>
        </section>
        <section className="home-help home-chat" aria-labelledby="home-help-title">
          <h2 id="home-help-title">{t('schemeChat')}</h2>
          <Link className="home-help-link" to="/scheme-chat" state={{ educationExample: true }}>
            {t('homeChatExample')}
            <span className="direction-arrow" aria-hidden="true">→</span>
          </Link>
        </section>
      </div>
    </main>
  );
}
