import { setLang, tr, useLang } from '../i18n';

/**
 * Explicit two-button English / Bangla language switcher.
 * Kept compact so it fits in Nav, Sign-in, and Public pages.
 */
export default function LanguageToggle() {
  const lang = useLang();
  return (
    <div className="lang-toggle no-print" role="group" aria-label={tr('Language', lang)}>
      <button
        type="button"
        className={`lang-btn${lang === 'en' ? ' active' : ''}`}
        aria-pressed={lang === 'en'}
        onClick={() => setLang('en')}
      >
        English
      </button>
      <button
        type="button"
        className={`lang-btn${lang === 'bn' ? ' active' : ''}`}
        aria-pressed={lang === 'bn'}
        onClick={() => setLang('bn')}
      >
        বাংলা
      </button>
    </div>
  );
}
