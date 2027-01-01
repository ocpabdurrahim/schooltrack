import { useEffect, useMemo, useState } from 'react';
import { type ClassRow, getSettings, listAllClasses } from '../data/admin';
import {
  type FeeHead,
  type Frequency,
  type StructureRow,
  currentYear,
  deleteFeeHead,
  listFeeHeads,
  listStructure,
  previousSessionAmounts,
  previousSessionYear,
  saveFeeHead,
  saveStructure,
  structureId,
} from '../data/fees';
import { normalizeSessionYear, ratesToCopy } from '../data/session';
import { bi, fmtNum, tr, trClassName, trFeeHead, useLang, type Lang } from '../i18n';

const FREQUENCY: Record<Frequency, string> = {
  MONTHLY: 'Every month',
  ONE_TIME: 'Once a session',
  EXAM: 'Per exam / term',
  PER_ABSENCE: 'Per absence day',
};

const examTermLabel = (terms: number | null | undefined, lang: Lang) => {
  if (terms === 0) return bi('Auto (from Exams list)', 'স্বয়ংক্রিয় (পরীক্ষার তালিকা থেকে)', lang);
  const n = typeof terms === 'number' && terms > 0 ? terms : 2;
  return bi(
    n === 1 ? '1 term / year' : `${n} terms / year`,
    `বছরে ${fmtNum(n, lang)} পর্ব`,
    lang,
  );
};

const blank = {
  headCode: '', headName: '', frequency: 'MONTHLY' as Frequency,
  terms: 2 as number | null,
  active: true, sortOrder: 0,
};

export default function FeeSetup() {
  const lang = useLang();
  const [heads, setHeads] = useState<FeeHead[]>([]);
  const [structure, setStructure] = useState<StructureRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [form, setForm] = useState<typeof blank & { feeHeadId?: string }>({ ...blank });
  const [className, setClassName] = useState('');
  const [year, setYear] = useState(currentYear());
  const [sameAsPrevious, setSameAsPrevious] = useState(false);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');

  const load = async (initial = false) => {
    const [h, s, c, settings] = await Promise.all([
      listFeeHeads(),
      listStructure(),
      listAllClasses(),
      initial ? getSettings().catch(() => null) : Promise.resolve(null),
    ]);
    setHeads(h);
    setStructure(s);
    const activeClasses = c.filter((x) => x.active !== false);
    setClasses(activeClasses);
    if (!className && activeClasses.length) setClassName(activeClasses[0].className);
    if (initial && settings?.sessionLabel) {
      const activeSession = normalizeSessionYear(settings.sessionLabel, currentYear());
      if (activeSession) setYear(activeSession);
    }
    setBusy(false);
  };

  useEffect(() => {
    load(true).catch(() => {
      setProblem(bi('Could not read the fee setup. Only the head, accounts or the office may.', 'ফি সেটআপ পড়া যায়নি। শুধু প্রধান শিক্ষক, হিসাবরক্ষক বা অফিস সহকারী এটি দেখতে পারেন।', lang));
      setBusy(false);
    });
  }, []);

  const prevYear = useMemo(
    () => previousSessionYear(structure, year),
    [structure, year],
  );
  const copyableAllCount = useMemo(
    () => ratesToCopy(structure, prevYear, year).length,
    [structure, prevYear, year],
  );

  // the rate card for the chosen class and session, as editable text
  useEffect(() => {
    const next: Record<string, string> = {};
    let anyInTarget = false;
    for (const h of heads) {
      const row = structure.find((r) => r.id === structureId(h.feeHeadId, className, year));
      if (row) anyInTarget = true;
      next[h.feeHeadId] = row ? String(row.amount) : '';
    }
    if (sameAsPrevious && prevYear && prevYear !== year.trim() && !anyInTarget) {
      setAmounts(previousSessionAmounts(heads, structure, className, prevYear));
    } else {
      setAmounts(next);
    }
  }, [heads, structure, className, year, prevYear]);

  function toggleSameAsPrevious(checked: boolean) {
    setSameAsPrevious(checked);
    setProblem('');
    setNote('');
    if (!checked) {
      const next: Record<string, string> = {};
      for (const h of heads) {
        const row = structure.find((r) => r.id === structureId(h.feeHeadId, className, year));
        next[h.feeHeadId] = row ? String(row.amount) : '';
      }
      setAmounts(next);
      return;
    }
    if (!prevYear || prevYear === year.trim()) return;
    const copied = previousSessionAmounts(heads, structure, className, prevYear);
    const filledCount = heads.filter(
      (h) => h.active !== false && (copied[h.feeHeadId] ?? '') !== '',
    ).length;
    setAmounts(copied);
    setNote(
      filledCount > 0
        ? bi(
            `Filled ${filledCount} field${filledCount === 1 ? '' : 's'} from ${prevYear} for ${className}. Update any amount and click Save rates.`,
            `${trClassName(className, lang)}-এর জন্য ${fmtNum(prevYear, lang)} থেকে ${fmtNum(filledCount, lang)}টি ঘর পূরণ করা হয়েছে। প্রয়োজনে পরিমাণ বদলে হার সংরক্ষণ করুন চাপুন।`,
            lang,
          )
        : bi(
            `No saved rates found for ${className} in ${prevYear}.`,
            `${fmtNum(prevYear, lang)} শিক্ষাবর্ষে ${trClassName(className, lang)}-এর কোনো সংরক্ষিত হার পাওয়া যায়নি।`,
            lang,
          ),
    );
  }

  async function copyAllClassesFromPrevious() {
    if (!prevYear || prevYear === year) return;
    const planned = ratesToCopy(structure, prevYear, year);
    if (!planned.length) {
      setNote(bi(`All rates from ${prevYear} are already set in ${year}.`, `${fmtNum(prevYear, lang)}-এর সব হার ${fmtNum(year, lang)} শিক্ষাবর্ষে ইতিমধ্যে নির্ধারিত আছে।`, lang));
      return;
    }
    setBusy(true); setProblem(''); setNote('');
    try {
      for (const r of planned) {
        await saveStructure({
          feeHeadId: r.feeHeadId,
          className: r.className,
          sessionYear: year.trim(),
          amount: r.amount,
        });
      }
      await load();
      setNote(bi(`Copied ${planned.length} rate(s) across classes from ${prevYear} to ${year}. Edit any class below if needed.`, `${fmtNum(prevYear, lang)} থেকে ${fmtNum(year, lang)} শিক্ষাবর্ষে সব শ্রেণিতে ${fmtNum(planned.length, lang)}টি হার অনুলিপি করা হয়েছে। প্রয়োজনে নিচে যেকোনো শ্রেণি সম্পাদনা করুন।`, lang));
    } catch {
      setProblem(bi('Could not copy rates from previous session.', 'পূর্ববর্তী শিক্ষাবর্ষ থেকে হার অনুলিপি করা যায়নি।', lang));
      setBusy(false);
    }
  }

  async function saveHead() {
    if (!form.headCode.trim() || !form.headName.trim()) {
      setProblem(bi('A fee head needs a short code and a name.', 'ফি খাতের জন্য একটি সংক্ষিপ্ত কোড ও নাম লাগবে।', lang));
      return;
    }
    setBusy(true); setProblem(''); setNote('');
    try {
      await saveFeeHead(form);
      setForm({ ...blank, sortOrder: (heads.at(-1)?.sortOrder ?? 0) + 1 });
      await load();
    } catch {
      setProblem(bi('That save was refused. Only an administrator may change the fee heads.', 'সংরক্ষণের অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন ফি খাত বদলাতে পারেন।', lang));
      setBusy(false);
    }
  }

  async function removeHead(h: FeeHead) {
    if (!window.confirm(
      bi(
        `Delete "${h.headName}" (${h.headCode}) and all its class rates?\n\nExisting payment receipts will not be deleted.`,
        `"${trFeeHead(h.headName, lang)}" (${h.headCode}) ও এর সব শ্রেণির হার মুছে ফেলবেন?\n\nবিদ্যমান পরিশোধের রসিদ মুছে ফেলা হবে না।`,
        lang,
      ),
    )) return;
    setBusy(true); setProblem(''); setNote('');
    try {
      const removedRates = await deleteFeeHead(h.feeHeadId);
      if (form.feeHeadId === h.feeHeadId) setForm({ ...blank });
      await load();
      setNote(bi(`Deleted "${h.headName}"${removedRates ? ` and ${removedRates} rate(s)` : ''}.`, `"${trFeeHead(h.headName, lang)}"${removedRates ? ` ও ${fmtNum(removedRates, lang)}টি হার` : ''} মুছে ফেলা হয়েছে।`, lang));
    } catch {
      setProblem(bi('Could not delete that fee head. Only an administrator may remove fee heads.', 'ফি খাতটি মোছা যায়নি। শুধু অ্যাডমিন ফি খাত মুছতে পারেন।', lang));
      setBusy(false);
    }
  }

  async function saveRates() {
    setBusy(true); setProblem(''); setNote('');
    try {
      let saved = 0;
      for (const h of heads) {
        const raw = (amounts[h.feeHeadId] ?? '').trim();
        if (raw === '') continue;            // blank means "not charged to this class"
        const amount = Number(raw);
        if (!Number.isFinite(amount) || amount < 0) continue;
        await saveStructure({ feeHeadId: h.feeHeadId, className, sessionYear: year, amount });
        saved++;
      }
      await load();
      setNote(bi(`${saved} rate${saved === 1 ? '' : 's'} saved for ${className}, ${year}.`, `${trClassName(className, lang)}, ${fmtNum(year, lang)} শিক্ষাবর্ষের জন্য ${fmtNum(saved, lang)}টি হার সংরক্ষিত হয়েছে।`, lang));
    } catch {
      setProblem(bi('That save was refused. Only an administrator may change the rates.', 'সংরক্ষণের অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন হার বদলাতে পারেন।', lang));
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Fee setup', lang)}</h1>
        <h2>{tr('What each class is charged, and how often', lang)}</h2>
        {note && <p style={{ color: 'var(--accent)', fontWeight: 600, marginBottom: 0 }}>{note}</p>}
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>{bi('Fee heads', 'ফি খাতসমূহ', lang)}</h2>
        {heads.map((h) => (
          <div className="row" key={h.feeHeadId}>
            <span style={{ color: 'var(--ink)' }}>
              {trFeeHead(h.headName, lang)}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{h.headCode}</span>
              {h.active === false && <span className="pill none" style={{ marginLeft: 8 }}>{bi('off', 'বন্ধ', lang)}</span>}
            </span>
            <span>
              <span style={{ color: 'var(--muted)', marginRight: 12 }}>
                {tr(FREQUENCY[h.frequency] ?? h.frequency, lang)}
                {h.frequency === 'EXAM' ? ` · ${examTermLabel(h.terms, lang)}` : ''}
              </span>
              <button className="link" onClick={() => {
                setForm({ ...h, terms: h.terms ?? 2 });
                setProblem('');
              }}>{tr('edit', lang)}</button>
              <button
                className="link"
                style={{ marginLeft: 10, color: 'var(--bad)' }}
                disabled={busy}
                onClick={() => removeHead(h)}
              >
                {tr('Delete', lang)}
              </button>
            </span>
          </div>
        ))}
        {!busy && heads.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi('No fee heads yet — add Tuition, Exam fee, Admission and so on below.', 'এখনো কোনো ফি খাত নেই — নিচে বেতন, পরীক্ষার ফি, ভর্তি ফি ইত্যাদি যোগ করুন।', lang)}
          </p>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="code">{tr('Code', lang)}</label>
            <input id="code" placeholder="TUITION" value={form.headCode}
                   disabled={!!form.feeHeadId}
                   onChange={(e) => setForm({ ...form, headCode: e.target.value })} />
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="name">{bi('Name', 'নাম', lang)}</label>
            <input id="name" placeholder={bi('Monthly tuition fee', 'মাসিক বেতন', lang)} value={form.headName}
                   onChange={(e) => setForm({ ...form, headName: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="freq">{bi('Charged', 'আদায়ের মেয়াদ', lang)}</label>
            <select id="freq" value={form.frequency}
                    onChange={(e) => {
                      const frequency = e.target.value as Frequency;
                      setForm({ ...form, frequency, terms: frequency === 'EXAM' ? (form.terms ?? 2) : null });
                    }}>
              {Object.entries(FREQUENCY).map(([k, v]) => <option key={k} value={k}>{tr(v, lang)}</option>)}
            </select>
          </div>
          {form.frequency === 'EXAM' && (
            <div style={{ flex: '1 1 170px' }}>
              <label htmlFor="terms">{bi('Terms / year', 'বছরে পর্ব', lang)}</label>
              <select
                id="terms"
                value={String(form.terms ?? 2)}
                onChange={(e) => setForm({ ...form, terms: Number(e.target.value) })}
              >
                <option value="2">{bi('2 terms (Half Yearly & Annual)', '২ পর্ব (অর্ধবার্ষিক ও বার্ষিক)', lang)}</option>
                <option value="1">{bi('1 term / year', 'বছরে ১ পর্ব', lang)}</option>
                <option value="3">{bi('3 terms / year', 'বছরে ৩ পর্ব', lang)}</option>
                <option value="0">{bi('Auto (match Exams list)', 'স্বয়ংক্রিয় (পরীক্ষার তালিকা অনুযায়ী)', lang)}</option>
              </select>
            </div>
          )}
          <div style={{ flex: '0 1 100px' }}>
            <label htmlFor="ord">{bi('Order', 'ক্রম', lang)}</label>
            <input id="ord" type="number" value={form.sortOrder || ''}
                   onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
          </div>
        </div>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={form.active}
                 onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          {bi('In use', 'ব্যবহারে আছে', lang)}
        </label>

        <button onClick={saveHead} disabled={busy}>
          {form.feeHeadId ? bi('Save fee head', 'ফি খাত সংরক্ষণ করুন', lang) : bi('Add fee head', 'ফি খাত যোগ করুন', lang)}
        </button>
        {form.feeHeadId && (
          <button className="link" style={{ marginLeft: 14 }}
                  onClick={() => setForm({ ...blank })}>{tr('Cancel', lang)}</button>
        )}
      </div>

      <div className="card">
        <h2>{bi('Rates', 'হারসমূহ', lang)}</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="cls">{tr('Class', lang)}</label>
            <select id="cls" value={className} onChange={(e) => setClassName(e.target.value)}>
              {[...new Set(classes.map((c) => c.className))].map((n) => (
                <option key={n} value={n}>{trClassName(n, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="yr">{tr('Session', lang)}</label>
            <input id="yr" value={year} onChange={(e) => setYear(e.target.value)} />
          </div>
        </div>

        {prevYear && prevYear !== year.trim() && (
          <div style={{
            display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginTop: 12,
          }}>
            <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', margin: 0, cursor: 'pointer' }}>
              <input
                type="checkbox"
                style={{ width: 'auto', margin: 0 }}
                checked={sameAsPrevious}
                disabled={busy || !className}
                onChange={(e) => toggleSameAsPrevious(e.target.checked)}
              />
              <span>{bi(`Same as Previous session (${prevYear})`, `পূর্ববর্তী শিক্ষাবর্ষের মতোই (${fmtNum(prevYear, lang)})`, lang)}</span>
            </label>
            {copyableAllCount > 0 && (
              <button
                type="button"
                className="ghost"
                style={{ marginTop: 0 }}
                disabled={busy}
                onClick={() => void copyAllClassesFromPrevious()}
              >
                {bi(`Copy all classes from ${prevYear} (${copyableAllCount})`, `${fmtNum(prevYear, lang)} থেকে সব শ্রেণি অনুলিপি করুন (${fmtNum(copyableAllCount, lang)})`, lang)}
              </button>
            )}
          </div>
        )}

        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 14, marginBottom: 0 }}>
          {bi('A rate is per class, not per section: Class 6 A and Class 6 B are charged the same. Leave a box empty and that head is simply not charged to this class.', 'হার শ্রেণি অনুযায়ী, শাখা অনুযায়ী নয়: ৬ষ্ঠ শ্রেণির A ও B শাখায় একই হার। কোনো ঘর খালি রাখলে ওই খাত এই শ্রেণির জন্য ধার্য হবে না।', lang)}
        </p>

        {heads.filter((h) => h.active !== false).map((h) => (
          <div key={h.feeHeadId} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor={`a-${h.feeHeadId}`}>
                {trFeeHead(h.headName, lang)}
                <span style={{ opacity: 0.7 }}>
                  {' · '}{tr(FREQUENCY[h.frequency], lang)}
                  {h.frequency === 'EXAM' ? ` (${examTermLabel(h.terms, lang)})` : ''}
                </span>
              </label>
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <input id={`a-${h.feeHeadId}`} type="number" inputMode="decimal"
                     value={amounts[h.feeHeadId] ?? ''}
                     onChange={(e) => setAmounts({ ...amounts, [h.feeHeadId]: e.target.value })} />
            </div>
          </div>
        ))}

        <button onClick={saveRates} disabled={busy || !className}>{bi('Save rates', 'হার সংরক্ষণ করুন', lang)}</button>
        {note && <span style={{ marginLeft: 12, color: 'var(--accent)' }}>{note}</span>}
      </div>
    </div>
  );
}
