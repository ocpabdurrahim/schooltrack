import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { roleLabel, useAuth } from '../auth';
import { getSettings } from '../data/admin';
import { activeItem, menuFor, shouldCollapse } from '../nav';
import SoundSwitch from './SoundSwitch';
import LanguageToggle from './LanguageToggle';
import { schoolNameFor, toBanglaDigits, tr, useLang } from '../i18n';
import { isAdminRole } from '../data/roles';

/**
 * The bar across the top.
 *
 * It used to be every link the person could reach, in one row, which ran off
 * the side of a laptop and was unusable on a phone. Now it is seven menus at
 * most (nav.ts decides which), each opening a panel — a dropdown on a desktop,
 * an accordion inside the collapsed menu on a small screen. The same markup
 * serves both; only the CSS differs, so there is one set of behaviour to get
 * right, not two.
 *
 * Opened by click, not hover: half the people using this are on a tablet at a
 * desk, where there is no hover, and a menu that opens as the pointer crosses
 * it is a menu that opens by accident.
 */
export default function Nav() {
  const { pathname } = useLocation();
  const { access, logout } = useAuth();
  const lang = useLang();
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);   // the menu panel, open?
  const [tight, setTight] = useState(false);           // too narrow for one line?
  const bar = useRef<HTMLElement | null>(null);
  const [schoolName, setSchoolName] = useState('');
  const [schoolBn, setSchoolBn] = useState('');
  const [sessionLabel, setSessionLabel] = useState('');

  const groups = menuFor(access);
  const active = activeItem(groups, pathname);

  /**
   * The school's own name, in the bar and in the browser tab.
   *
   * One deployment serves one school, so "SchoolTrack" told the person
   * nothing they did not already know, while the name of their own school
   * tells a teacher with three tabs open which one this is.
   *
   * Read HERE rather than in App: the name lives in settings/school, which
   * the rules open only to staff and guardians, and this bar is mounted only
   * once somebody has access. On the sign-in and public pages the name is
   * genuinely unreadable, so they keep the static title from index.html.
   *
   * One document, once per load, and the Firestore cache answers it offline.
   * `none` is skipped: signed in without access, the read would be refused.
   */
  useEffect(() => {
    if (access.kind !== 'staff' && access.kind !== 'guardian') return;
    let alive = true;
    getSettings()
      .then((s) => {
        if (!alive || !s) return;
        if (s.instituteName?.trim()) setSchoolName(s.instituteName.trim());
        if (s.instituteNameBn?.trim()) setSchoolBn(s.instituteNameBn.trim());
        setSessionLabel(s.sessionLabel?.trim() ?? '');
      })
      .catch(() => {});   // denied or offline: the fallback below is fine
    return () => { alive = false; };
  }, [access.kind]);

  const displaySchool = schoolName ? schoolNameFor(schoolName, schoolBn, lang) : 'SchoolTrack';

  useEffect(() => {
    document.title = displaySchool;
  }, [displaySchool]);

  /**
   * Who you are signed in as. This matters more than it used to: marks are
   * scoped to a teacher's own papers and a register to their own section, so
   * "why can't I see Class 8?" is usually "you are signed in as somebody
   * else". The name answers that, and the address is on hover for when two
   * accounts share a name. Falls back to the address, so it is never blank.
   */
  const who = access.kind === 'staff' || access.kind === 'guardian'
    ? { name: access.name.trim() || access.email, email: access.email }
    : null;

  /**
   * Does the whole bar fit on one line?
   *
   * MEASURED, not assumed from the window width. A stylesheet cannot know
   * how many menus a role is given or how long their labels are, and the
   * number that used to decide this went stale the moment a menu was added:
   * see shouldCollapse in nav.ts.
   *
   * The reading is taken with `tight` OFF, because the expanded row is the
   * layout being asked about. While the bar is collapsed the menu hangs
   * below it and is not on the line at all, so measuring it there would
   * always answer "it fits" and the bar would spring open again. The class
   * comes off and goes back on inside one task, so nothing is painted in
   * between and there is no flicker.
   */
  const fit = useCallback(() => {
    const nav = bar.current;
    if (!nav) return;
    const was = nav.classList.contains('tight');
    if (was) nav.classList.remove('tight');

    const style = getComputedStyle(nav);
    const gap = parseFloat(style.columnGap) || 0;
    const room = nav.getBoundingClientRect().width
      - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

    // Only what is actually drawn on the line: the Menu button is display:none
    // while expanded, so it measures zero and is rightly left out.
    //
    // Fractional widths, from the rects rather than offsetWidth. offsetWidth
    // is rounded to whole pixels, and four children each rounded down by up
    // to half a pixel hid two pixels of the bar -- enough for a window at
    // 1150px to report a comfortable fit and still scroll sideways.
    let wide = 0;
    let drawn = 0;
    for (const child of Array.from(nav.children) as HTMLElement[]) {
      const w = Math.max(child.getBoundingClientRect().width, child.scrollWidth);
      if (w > 0) { wide += w; drawn += 1; }
    }
    // Up, not down: half a pixel over still puts a scrollbar on the page.
    const needed = Math.ceil(wide + gap * Math.max(0, drawn - 1));

    if (was) nav.classList.add('tight');
    setTight(shouldCollapse(needed, room, was));
  }, []);

  /**
   * Re-measure when the bar's width changes, and when its CONTENTS change —
   * signing in as somebody else swaps both the menus and the name, and the
   * bar itself never changes size, so a width observer alone would miss it.
   */
  const shape = `${lang}|${groups.map((g) => g.label).join('|')}|${who?.name ?? ''}|${sessionLabel}`;

  useLayoutEffect(() => {
    fit();
    const nav = bar.current;
    if (!nav || typeof ResizeObserver === 'undefined') return undefined;
    // Straight through, with no requestAnimationFrame in the way. A frame is
    // already the most often this can fire, so throttling bought nothing --
    // and it cost: frames do not run while the tab is not being painted, so
    // a window resized in the background was measured only much later, if at
    // all. That was not theoretical; it left the bar overflowing at 1100px.
    const watch = new ResizeObserver(fit);
    watch.observe(nav);
    return () => watch.disconnect();
  }, [fit, shape]);

  // Widening the window past the collapse leaves the panel open over a bar
  // that no longer has a button to close it.
  useEffect(() => { if (!tight) setCollapsed(false); }, [tight]);

  // Going somewhere closes whatever was open. Without this the panel is still
  // hanging over the page you just navigated to.
  useEffect(() => {
    setOpenGroup(null);
    setCollapsed(false);
  }, [pathname]);

  // Escape, and a click anywhere else. A dropdown with neither follows you
  // around the screen until you click the exact button again.
  useEffect(() => {
    if (openGroup === null && !collapsed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpenGroup(null); setCollapsed(false); }
    };
    const onDown = (e: MouseEvent) => {
      if (bar.current && !bar.current.contains(e.target as Node)) {
        setOpenGroup(null);
        setCollapsed(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [openGroup, collapsed]);

  if (access.kind === 'loading' || access.kind === 'signedOut') return null;

  return (
    <nav className={`nav${tight ? ' tight' : ''}`} aria-label="Main" ref={bar}>
      <Link className="nav-brand" to="/"
            aria-label={`${displaySchool} home`}>
        <i aria-hidden="true" />{displaySchool}
      </Link>
      {sessionLabel && (
        access.kind === 'staff' && isAdminRole(access.role) ? (
          <Link
            className="nav-session"
            to="/setup/new-session"
            title={lang === 'bn' ? `চলতি শিক্ষাবর্ষ: ${toBanglaDigits(sessionLabel)}` : `Current academic session: ${sessionLabel}`}
          >
            {tr(`Session ${sessionLabel}`, lang)}
          </Link>
        ) : (
          <span
            className="nav-session"
            title={lang === 'bn' ? `চলতি শিক্ষাবর্ষ: ${toBanglaDigits(sessionLabel)}` : `Current academic session: ${sessionLabel}`}
          >
            {tr(`Session ${sessionLabel}`, lang)}
          </span>
        )
      )}

      {/* Outside the collapsible part on purpose: a guardian has no menus, so
          no Menu button either, and Home inside it would be unreachable. */}
      <Link className={`nav-top nav-home${pathname === '/' ? ' here' : ''}`} to="/">{tr('Home', lang)}</Link>

      {groups.length > 0 && (
        <button
          type="button"
          className={`nav-burger${collapsed ? ' open' : ''}`}
          aria-expanded={collapsed}
          aria-controls="nav-menu"
          aria-label={collapsed
            ? (lang === 'bn' ? 'মেনু বন্ধ করুন' : 'Close the menu')
            : (lang === 'bn' ? 'মেনু খুলুন' : 'Open the menu')}
          onClick={() => { setCollapsed(!collapsed); setOpenGroup(null); }}
        >
          <span aria-hidden="true"><b /><b /><b /></span>{tr('Menu', lang)}
        </button>
      )}

      <div className={`nav-menu${collapsed ? ' open' : ''}`} id="nav-menu">
        {groups.map((group) => {
          const isOpen = openGroup === group.label;
          const isHere = active?.group.label === group.label;
          return (
            <div className="nav-group" key={group.label}>
              <button
                type="button"
                className={`nav-top${isHere ? ' here' : ''}${isOpen ? ' showing' : ''}`}
                aria-expanded={isOpen}
                aria-haspopup="true"
                onClick={() => setOpenGroup(isOpen ? null : group.label)}
              >
                {tr(group.label, lang)}
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor"
                     strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {isOpen && (
                <div className="nav-panel">
                  {group.items.map((item) => {
                    const here = active?.item.to === item.to;
                    return (
                      <Link
                        key={item.to}
                        className={`nav-item${here ? ' here' : ''}`}
                        to={item.to}
                        aria-current={here ? 'page' : undefined}
                      >
                        <span>{tr(item.label, lang)}</span>
                        {item.hint && <small>{tr(item.hint, lang)}</small>}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="nav-user">
        <LanguageToggle />
        {who && access.kind === 'staff' ? (
          <Link
            className="nav-who"
            to="/profile"
            title={lang === 'bn' ? 'আপনার প্রোফাইল দেখুন বা আপডেট করুন' : 'View or update your profile'}
          >
            {who.name}
          </Link>
        ) : who && (
          <span
            className="nav-who"
            title={who.name === who.email ? who.email : `${who.name} · ${who.email}`}
          >
            {who.name}
          </span>
        )}
        {access.kind === 'staff' && <span className="nav-role">{tr(roleLabel(access.role), lang)}</span>}
        {access.kind === 'guardian' && <span className="nav-role">{tr('Guardian', lang)}</span>}
        {/* Every screen, because the sounds are not all on one screen: the
            bell is the gate's and the buzz is mark entry's. */}
        <SoundSwitch />
        <button type="button" className="nav-signout" onClick={() => void logout()}>{tr('Sign out', lang)}</button>
      </div>
    </nav>
  );
}
