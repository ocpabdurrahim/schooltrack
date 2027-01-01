import { useEffect, useMemo, useState } from 'react';
import { type SchoolSettings, getSettings, saveSettings } from '../data/admin';
import { todayInDhaka } from '../data/attendance';
import {
  MAX_HOLIDAY_RANGE_DAYS,
  WEEKDAY_CODES,
  type Holiday,
  datesInRange,
  holidayMap,
  listHolidays,
  removeHoliday,
  saveHolidays,
  weekdayOf,
  workingDays,
} from '../data/attendanceReports';
import { bi, fmtNum, tr, trDay, useLang } from '../i18n';

/**
 * The holiday calendar and the weekend, which together decide what a working
 * day is. APEX p38.
 *
 * A holiday is the one record in this app that can be deleted: a day marked by
 * mistake has to come back, and nothing else points at it. Attendance already
 * marked on a day later made a holiday is left alone — the register says what
 * happened, and the calendar should not rewrite it.
 */
export default function Holidays() {
  const lang = useLang();
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [year, setYear] = useState(todayInDhaka().slice(0, 4));

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [name, setName] = useState('');

  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  async function reload(forYear: string) {
    setHolidays(await listHolidays(`${forYear}-01-01`, `${forYear}-12-31`));
  }

  useEffect(() => {
    Promise.all([getSettings(), listHolidays(`${year}-01-01`, `${year}-12-31`)])
      .then(([s, h]) => { setSchool(s); setHolidays(h); })
      .catch(() => setProblem(bi('Could not read the calendar.', 'ছুটির ক্যালেন্ডার পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    setBusy(true);
    reload(year)
      .catch(() => setProblem(bi('Could not read the calendar.', 'ছুটির ক্যালেন্ডার পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, [year]);

  const weekend = school?.weekendDays ?? ['FRI', 'SAT'];
  const map = useMemo(() => holidayMap(holidays), [holidays]);

  const byMonth = useMemo(() => {
    const out: Record<string, number> = {};
    for (let m = 1; m <= 12; m++) {
      const month = `${year}-${String(m).padStart(2, '0')}`;
      out[month] = workingDays(month, weekend, map).length;
    }
    return out;
  }, [year, weekend, map]);

  const rangeDates = useMemo(
    () => (fromDate ? datesInRange(fromDate, toDate) : []),
    [fromDate, toDate],
  );

  async function add() {
    const trimmed = name.trim();
    if (!fromDate || !trimmed) { setProblem(bi('A holiday needs a date and a name.', 'ছুটির জন্য তারিখ ও নাম দুটোই লাগবে।', lang)); return; }
    if (toDate && toDate < fromDate) {
      setProblem(bi('End date must not be before start date.', 'শেষের তারিখ শুরুর তারিখের আগে হতে পারবে না।', lang));
      return;
    }
    if (rangeDates.length === 0) {
      setProblem(bi(`Enter valid dates within ${MAX_HOLIDAY_RANGE_DAYS} days.`, `${fmtNum(MAX_HOLIDAY_RANGE_DAYS, lang)} দিনের মধ্যে সঠিক তারিখ দিন।`, lang));
      return;
    }
    setBusy(true); setProblem(''); setNote('');
    try {
      await saveHolidays(rangeDates, trimmed);
      const targetYear = fromDate.slice(0, 4);
      await reload(targetYear);
      if (targetYear !== year) setYear(targetYear);
      setNote(
        rangeDates.length === 1
          ? bi(`${trimmed} saved for ${rangeDates[0]}.`, `${tr(trimmed, lang)} ${fmtNum(rangeDates[0], lang)} তারিখের জন্য সংরক্ষিত হয়েছে।`, lang)
          : bi(
              `${trimmed} saved for ${rangeDates[0]} to ${rangeDates[rangeDates.length - 1]} (${rangeDates.length} days).`,
              `${tr(trimmed, lang)} ${fmtNum(rangeDates[0], lang)} থেকে ${fmtNum(rangeDates[rangeDates.length - 1], lang)} পর্যন্ত (${fmtNum(rangeDates.length, lang)} দিন) সংরক্ষিত হয়েছে।`,
              lang,
            ),
      );
      setName('');
      setToDate('');
    } catch {
      setProblem(bi('That was refused. Only an administrator may change the calendar.', 'অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন ছুটির ক্যালেন্ডার বদলাতে পারেন।', lang));
    }
    setBusy(false);
  }

  async function drop(h: Holiday) {
    setBusy(true); setProblem(''); setNote('');
    try {
      await removeHoliday(h.date);
      await reload(year);
      setNote(bi(`${h.name} removed from ${h.date}.`, `${fmtNum(h.date, lang)} তারিখ থেকে ${tr(h.name, lang)} মুছে ফেলা হয়েছে।`, lang));
    } catch {
      setProblem('That was refused. Only an administrator may change the calendar.');
    }
    setBusy(false);
  }

  async function toggleWeekend(code: string) {
    if (!school) return;
    const next = weekend.includes(code)
      ? weekend.filter((d) => d !== code)
      : [...weekend, code];
    setBusy(true); setProblem(''); setNote('');
    try {
      await saveSettings({ ...school, weekendDays: next });
      setSchool({ ...school, weekendDays: next });
    } catch {
      setProblem(bi('That was refused. Only an administrator may change the weekend.', 'অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন সাপ্তাহিক ছুটি বদলাতে পারেন।', lang));
    }
    setBusy(false);
  }

  const years = [String(Number(year) - 1), year, String(Number(year) + 1)]
    .filter((v, i, a) => a.indexOf(v) === i);

  return (
    <div className="wrap">
      <div className="card">
        <h1>{bi('Holidays', 'ছুটির তালিকা', lang)}</h1>
        <h2>{bi('What counts as a working day', 'কোন দিন কর্মদিবস হিসেবে গণনা হবে', lang)}</h2>

        <label htmlFor="yr">{bi('Year', 'বছর', lang)}</label>
        <select id="yr" value={year} onChange={(e) => setYear(e.target.value)}>
          {years.map((y) => <option key={y} value={y}>{fmtNum(y, lang)}</option>)}
        </select>

        {problem && <div className="err">{problem}</div>}
        {note && <div style={{ color: 'var(--accent)', fontSize: 14 }}>{note}</div>}
        {busy && <p>{bi('Working…', 'হিসাব হচ্ছে…', lang)}</p>}
      </div>

      <div className="card">
        <h2>{bi('Weekend', 'সাপ্তাহিক ছুটি', lang)}</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {WEEKDAY_CODES.map((code) => {
            const on = weekend.includes(code);
            return (
              <button
                key={code}
                onClick={() => toggleWeekend(code)}
                disabled={busy || !school}
                style={{
                  width: 64, padding: '8px 0',
                  background: on ? 'var(--accent)' : 'transparent',
                  color: on ? '#fff' : 'var(--ink)',
                  border: '1px solid var(--line)',
                }}
              >
                {trDay(code, lang)}
              </button>
            );
          })}
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {weekend.length === 0
            ? bi('With no weekend set, every day that is not a holiday is a working day.', 'সাপ্তাহিক ছুটি নির্ধারিত না থাকলে ছুটির দিন ছাড়া প্রতিদিনই কর্মদিবস।', lang)
            : bi(
                `${weekend.join(' and ')} are not working days.`,
                `${weekend.map((d) => trDay(d, lang)).join(' ও ')} কর্মদিবস নয়।`,
                lang,
              )}
          {!school && bi(' Save the school settings first.', ' আগে বিদ্যালয়ের সেটিংস সংরক্ষণ করুন।', lang)}
        </p>
      </div>

      <div className="card">
        <h2>{bi('Add a holiday or date range', 'ছুটি বা তারিখের পরিসর যোগ করুন', lang)}</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="dt-from">{bi('From date', 'শুরুর তারিখ', lang)}</label>
            <input
              id="dt-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="dt-to">{bi('To date (optional)', 'শেষের তারিখ (ঐচ্ছিক)', lang)}</label>
            <input
              id="dt-to"
              type="date"
              min={fromDate || undefined}
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <div style={{ flex: '2 1 220px' }}>
            <label htmlFor="nm">{bi('Name', 'নাম', lang)}</label>
            <input id="nm" placeholder={bi('Victory Day or Eid Vacation', 'বিজয় দিবস বা ঈদের ছুটি', lang)} value={name}
                   onChange={(e) => setName(e.target.value)} />
          </div>
        </div>
        <button onClick={add} disabled={busy}>
          {rangeDates.length > 1 ? bi(`Save ${rangeDates.length} holidays`, `${fmtNum(rangeDates.length, lang)} দিনের ছুটি সংরক্ষণ করুন`, lang) : bi('Save holiday', 'ছুটি সংরক্ষণ করুন', lang)}
        </button>
        {fromDate && (!toDate || toDate === fromDate) && (
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {bi(
              `${fromDate} is a ${weekdayOf(fromDate)}${weekend.includes(weekdayOf(fromDate)) ? ' — already a weekend, so this changes nothing.' : '.'}`,
              `${fmtNum(fromDate, lang)} ${trDay(weekdayOf(fromDate), lang)}বার${weekend.includes(weekdayOf(fromDate)) ? ' — ইতিমধ্যেই সাপ্তাহিক ছুটি, তাই এতে কিছু বদলাবে না।' : '।'}`,
              lang,
            )}
          </p>
        )}
        {fromDate && toDate && toDate < fromDate && (
          <p style={{ color: '#b42318', fontSize: 13, marginBottom: 0 }}>
            {bi('End date is before start date.', 'শেষের তারিখ শুরুর তারিখের আগে।', lang)}
          </p>
        )}
        {fromDate && toDate && toDate > fromDate && (
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {rangeDates.length === 0
              ? bi(`Range cannot exceed ${MAX_HOLIDAY_RANGE_DAYS} days.`, `পরিসর ${fmtNum(MAX_HOLIDAY_RANGE_DAYS, lang)} দিনের বেশি হতে পারবে না।`, lang)
              : bi(
                  `${rangeDates.length} days (${fromDate} to ${toDate}) — ${rangeDates.filter((d) => !weekend.includes(weekdayOf(d))).length} non-weekend day(s) affected.`,
                  `${fmtNum(rangeDates.length, lang)} দিন (${fmtNum(fromDate, lang)} থেকে ${fmtNum(toDate, lang)}) — সাপ্তাহিক ছুটি ছাড়া ${fmtNum(rangeDates.filter((d) => !weekend.includes(weekdayOf(d))).length, lang)} দিন প্রভাবিত হবে।`,
                  lang,
                )}
          </p>
        )}
      </div>

      <div className="card">
        <h2>{bi(`${holidays.length} holiday${holidays.length === 1 ? '' : 's'} in ${year}`, `${fmtNum(year, lang)} সালে ${fmtNum(holidays.length, lang)} দিন ছুটি`, lang)}</h2>
        {holidays.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi(`Nothing in ${year} yet.`, `${fmtNum(year, lang)} সালে এখনো কিছু নেই।`, lang)}
          </p>
        )}
        {holidays.map((h) => (
          <div className="row" key={h.date}>
            <span style={{ color: 'var(--ink)' }}>
              {tr(h.name, lang)}
              <span style={{ color: 'var(--muted)' }}> · {fmtNum(h.date, lang)} ({trDay(weekdayOf(h.date), lang)})</span>
            </span>
            <button className="link" onClick={() => drop(h)} disabled={busy}>{tr('remove', lang)}</button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>{bi(`Working days in ${year}`, `${fmtNum(year, lang)} সালে কর্মদিবস`, lang)}</h2>
        {Object.entries(byMonth).map(([month, count]) => (
          <div className="row" key={month}>
            <span>
              {tr(
                new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
                  month: 'long', timeZone: 'UTC',
                }),
                lang,
              )}
            </span>
            <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{fmtNum(count, lang)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
