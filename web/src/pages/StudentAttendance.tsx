import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { type SchoolSettings, getSettings } from '../data/admin';
import { STATUS_LABEL, todayInDhaka } from '../data/attendance';
import {
  type StudentMonth,
  WEEKDAY_CODES,
  daysInMonth,
  holidayMap,
  listHolidays,
  marksForStudentMonth,
  studentMonth,
  weekdayOf,
} from '../data/attendanceReports';
import { longMonth } from '../data/dashboard';
import { type StudentDetail, getStudent } from '../data/people';
import { formatClassLabel } from '../data/attendance';
import { bi, fmtNum, schoolNameFor, studentDisplayName, tr, trClassName, trDay, trPeriodLabel, useLang } from '../i18n';

const STATUS_BN: Record<string, string> = {
  P: 'উপস্থিত',
  A: 'অনুপস্থিত',
  L: 'বিলম্বে',
  E: 'ছুটি',
};

function fmtMonthHeader(ym: string, lang: ReturnType<typeof useLang>): string {
  const full = longMonth(ym);
  if (lang === 'en') return full.toUpperCase();
  const [mName, y] = full.split(' ');
  return `${trPeriodLabel(mName ?? '', lang)} ${fmtNum(y ?? '', lang)}`.trim();
}

/**
 * One child's attendance, month by month — the report a parent opens.
 *
 * A calendar rather than a list, because a parent reads a month the way it sits
 * on a wall: the 14th is a square, not row fourteen. Weekends and holidays are
 * drawn as what they are, so a blank Tuesday cannot be mistaken for an absence
 * — the two look nothing alike, and the summary counts them apart.
 *
 * Staff can open the same page from the student's record; the rules allow a
 * guardian only their own children, and this page says so plainly rather than
 * showing a refusal that reads like a fault in the app.
 */
export default function StudentAttendance() {
  const lang = useLang();
  const { studentId = '' } = useParams();
  const { access } = useAuth();
  const mine = access.kind !== 'guardian' || access.studentIds.includes(studentId);

  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [month, setMonth] = useState(todayInDhaka().slice(0, 7));
  const [sheet, setSheet] = useState<StudentMonth | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'forbidden' | 'error'>('loading');

  useEffect(() => {
    if (!mine) { setState('forbidden'); return; }
    (async () => {
      try {
        const [s, settings] = await Promise.all([getStudent(studentId), getSettings()]);
        if (!s) { setState('missing'); return; }
        setStudent(s);
        setSchool(settings);
        setState('ready');
      } catch {
        setState('error');
      }
    })();
  }, [studentId, mine]);

  useEffect(() => {
    if (state !== 'ready') return;
    (async () => {
      const days = daysInMonth(month);
      // Both are allowed to fail without taking the report with them: without
      // the holidays the calendar simply shows those days as working.
      const [marks, holidays] = await Promise.all([
        marksForStudentMonth(studentId, month).catch(() => []),
        listHolidays(days[0], days[days.length - 1]).catch(() => []),
      ]);
      const weekend = school?.weekendDays?.length ? school.weekendDays : ['FRI', 'SAT'];
      setSheet(studentMonth(month, marks, weekend, holidayMap(holidays)));
    })();
  }, [studentId, month, state, school]);

  if (state === 'forbidden') {
    return (
      <div className="wrap">
        <div className="card">
          <h1>{bi('Not your student', 'আপনার শিক্ষার্থী নয়', lang)}</h1>
          <p className="panel-note">
            {bi(
              'This account may only see the children listed against it. If that is wrong, the school has to add them.',
              'এই অ্যাকাউন্টটি কেবল যুক্ত সন্তানের তথ্যই দেখতে পারবে। তথ্য ভুল হলে বিদ্যালয় থেকে যুক্ত করতে হবে।',
              lang,
            )}
          </p>
        </div>
      </div>
    );
  }
  if (state === 'loading') return <div className="wrap"><div className="card">{tr('Loading…', lang)}</div></div>;
  if (state === 'missing') return <div className="wrap"><div className="card">{bi('No such student.', 'এই শিক্ষার্থীকে পাওয়া যায়নি।', lang)}</div></div>;
  if (state === 'error') return <div className="wrap"><div className="card err">{bi('Could not read that student.', 'শিক্ষার্থীর তথ্য পড়া যায়নি।', lang)}</div></div>;

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{bi('Attendance report', 'উপস্থিতি প্রতিবেদন', lang)}</h1>
        <h2>
          {studentDisplayName(student, lang)} · {trClassName(formatClassLabel(student?.className, student?.section), lang)} · {tr('Roll', lang)} {fmtNum(student?.rollNo, lang)}
        </h2>
        <label htmlFor="month">{bi('Month', 'মাস', lang)}</label>
        <input id="month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <button onClick={() => window.print()}>{tr('Print', lang)}</button>
        <Link to={`/students/${studentId}`} style={{ marginLeft: 14, fontSize: 14 }}>
          {bi('Back to the student', 'শিক্ষার্থীর পাতায় ফিরে যান', lang)}
        </Link>
      </div>

      {sheet && (
        <div className="card print-sheet">
          <div style={{ textAlign: 'center', marginBottom: 14 }}>
            <strong style={{ fontSize: 17 }}>
              {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang)}
            </strong>
            <div style={{ fontSize: 14, color: 'var(--muted)' }}>
              {bi(`ATTENDANCE — ${fmtMonthHeader(month, 'en')}`, `উপস্থিতি — ${fmtMonthHeader(month, lang)}`, lang)}
            </div>
            <div style={{ fontSize: 14, marginTop: 6 }}>
              {studentDisplayName(student, lang)} · {trClassName(formatClassLabel(student?.className, student?.section), lang)} · {tr('Roll', lang)} {fmtNum(student?.rollNo, lang)}
            </div>
          </div>

          <div className="tiles" style={{ marginBottom: 16 }}>
            <Tile value={sheet.percent === null ? '—' : `${fmtNum(sheet.percent, lang)}%`} label={bi('of days marked', 'হাজিরার হার', lang)}
                  tone={sheet.percent !== null && sheet.percent < 75 ? 'poor' : 'good'} />
            <Tile value={fmtNum(sheet.present, lang)} label={bi('present', 'উপস্থিত', lang)} />
            <Tile value={fmtNum(sheet.absent, lang)} label={bi('absent', 'অনুপস্থিত', lang)} />
            <Tile value={fmtNum(sheet.late, lang)} label={bi('late', 'বিলম্বে', lang)} />
            <Tile value={fmtNum(sheet.leave, lang)} label={bi('leave', 'ছুটি', lang)} />
            <Tile value={fmtNum(sheet.workingDays, lang)} label={bi('working days', 'কার্যদিবস', lang)} />
          </div>

          <div className="cal">
            {WEEKDAY_CODES.map((code) => <div className="cal-head" key={code}>{trDay(code, lang)}</div>)}
            {/* the month starts on its own weekday, not on Sunday */}
            {Array.from({ length: WEEKDAY_CODES.indexOf(weekdayOf(sheet.days[0].date)) }).map((_, i) => (
              <div key={`pad-${i}`} />
            ))}
            {sheet.days.map((d) => (
              <div
                key={d.date}
                className={`cal-day ${d.kind}${d.status ? ` s-${d.status}` : ''}`}
                title={d.holiday ?? (d.status ? (lang === 'bn' ? STATUS_BN[d.status] : STATUS_LABEL[d.status]) : undefined)}
              >
                <span className="cal-num">{fmtNum(Number(d.date.slice(8)), lang)}</span>
                <span className="cal-mark">
                  {d.status ?? (d.kind === 'holiday' ? '·' : '')}
                </span>
              </div>
            ))}
          </div>

          <div className="cal-legend">
            <span><i className="s-P" />P {bi('present', 'উপস্থিত', lang)}</span>
            <span><i className="s-A" />A {bi('absent', 'অনুপস্থিত', lang)}</span>
            <span><i className="s-L" />L {bi('late', 'বিলম্বে', lang)}</span>
            <span><i className="s-E" />E {bi('leave', 'ছুটি', lang)}</span>
            <span><i className="holiday" />{bi('holiday', 'সরকারি ছুটি', lang)}</span>
            <span><i className="weekend" />{bi('weekend', 'সাপ্তাহিক ছুটি', lang)}</span>
          </div>

          {sheet.days.some((d) => d.kind === 'holiday') && (
            <p className="panel-note" style={{ marginTop: 12 }}>
              {bi('Holidays this month:', 'এই মাসের ছুটিসমূহ:', lang)}{' '}
              {sheet.days.filter((d) => d.kind === 'holiday')
                .map((d) => `${fmtNum(Number(d.date.slice(8)), lang)} ${d.holiday ?? ''}`.trim())
                .join(' · ')}
            </p>
          )}

          <p className="panel-note" style={{ marginTop: 10, lineHeight: 1.5 }}>
            {lang === 'bn' ? (
              <>
                শতকরা হার কেবল যেসব কার্যদিবসে হাজিরা নেওয়া হয়েছে তার ওপর গণনা করা হয়েছে
                {sheet.notMarked > 0 && (
                  <> — এই মাসে {fmtNum(sheet.notMarked, lang)}টি কার্যদিবসে হাজিরা নেওয়া হয়নি এবং সেগুলো অনুপস্থিতি হিসেবে ধরা হয়নি</>
                )}।
                {' '}বিলম্বে উপস্থিতিও উপস্থিত হিসেবে গণ্য হয় এবং আলাদাভাবে দেখানো হয়েছে।
              </>
            ) : (
              <>
                The percentage is of the days attendance was actually taken
                {sheet.notMarked > 0 && (
                  <> — {sheet.notMarked} working day{sheet.notMarked === 1 ? '' : 's'} this month
                    {' '}{sheet.notMarked === 1 ? 'was' : 'were'} not marked at all, and{' '}
                    {sheet.notMarked === 1 ? 'that day is' : 'those days are'} left out rather than counted
                    against your child</>
                )}.
                {' '}A late arrival counts as present, and is also shown on its own.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

function Tile({ value, label, tone }: { value: number | string; label: string; tone?: 'good' | 'poor' }) {
  return (
    <div className="tile">
      <div className={`tile-value${tone ? ` ${tone}` : ''}`}>{value}</div>
      <div className="tile-label">{label}</div>
    </div>
  );
}
