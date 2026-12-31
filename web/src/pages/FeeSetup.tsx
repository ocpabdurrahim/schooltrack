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

const FREQUENCY: Record<Frequency, string> = {
  MONTHLY: 'Every month',
  ONE_TIME: 'Once a session',
  EXAM: 'Per exam / term',
  PER_ABSENCE: 'Per absence day',
};

const examTermLabel = (terms?: number | null) => {
  if (terms === 0) return 'Auto (from Exams list)';
  const n = typeof terms === 'number' && terms > 0 ? terms : 2;
  return n === 1 ? '1 term / year' : `${n} terms / year`;
};

const blank = {
  headCode: '', headName: '', frequency: 'MONTHLY' as Frequency,
  terms: 2 as number | null,
  active: true, sortOrder: 0,
};

export default function FeeSetup() {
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
      setProblem('Could not read the fee setup. Only the head, accounts or the office may.');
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
        ? `Filled ${filledCount} field${filledCount === 1 ? '' : 's'} from ${prevYear} for ${className}. Update any amount and click Save rates.`
        : `No saved rates found for ${className} in ${prevYear}.`,
    );
  }

  async function copyAllClassesFromPrevious() {
    if (!prevYear || prevYear === year) return;
    const planned = ratesToCopy(structure, prevYear, year);
    if (!planned.length) {
      setNote(`All rates from ${prevYear} are already set in ${year}.`);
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
      setNote(`Copied ${planned.length} rate(s) across classes from ${prevYear} to ${year}. Edit any class below if needed.`);
    } catch {
      setProblem('Could not copy rates from previous session.');
      setBusy(false);
    }
  }

  async function saveHead() {
    if (!form.headCode.trim() || !form.headName.trim()) {
      setProblem('A fee head needs a short code and a name.');
      return;
    }
    setBusy(true); setProblem(''); setNote('');
    try {
      await saveFeeHead(form);
      setForm({ ...blank, sortOrder: (heads.at(-1)?.sortOrder ?? 0) + 1 });
      await load();
    } catch {
      setProblem('That save was refused. Only an administrator may change the fee heads.');
      setBusy(false);
    }
  }

  async function removeHead(h: FeeHead) {
    if (!window.confirm(
      `Delete "${h.headName}" (${h.headCode}) and all its class rates?\n\n` +
      'Existing payment receipts will not be deleted.',
    )) return;
    setBusy(true); setProblem(''); setNote('');
    try {
      const removedRates = await deleteFeeHead(h.feeHeadId);
      if (form.feeHeadId === h.feeHeadId) setForm({ ...blank });
      await load();
      setNote(`Deleted "${h.headName}"${removedRates ? ` and ${removedRates} rate(s)` : ''}.`);
    } catch {
      setProblem('Could not delete that fee head. Only an administrator may remove fee heads.');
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
      setNote(`${saved} rate${saved === 1 ? '' : 's'} saved for ${className}, ${year}.`);
    } catch {
      setProblem('That save was refused. Only an administrator may change the rates.');
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>Fee setup</h1>
        <h2>What each class is charged, and how often</h2>
        {note && <p style={{ color: 'var(--accent)', fontWeight: 600, marginBottom: 0 }}>{note}</p>}
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>Fee heads</h2>
        {heads.map((h) => (
          <div className="row" key={h.feeHeadId}>
            <span style={{ color: 'var(--ink)' }}>
              {h.headName}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{h.headCode}</span>
              {h.active === false && <span className="pill none" style={{ marginLeft: 8 }}>off</span>}
            </span>
            <span>
              <span style={{ color: 'var(--muted)', marginRight: 12 }}>
                {FREQUENCY[h.frequency] ?? h.frequency}
                {h.frequency === 'EXAM' ? ` · ${examTermLabel(h.terms)}` : ''}
              </span>
              <button className="link" onClick={() => {
                setForm({ ...h, terms: h.terms ?? 2 });
                setProblem('');
              }}>edit</button>
              <button
                className="link"
                style={{ marginLeft: 10, color: 'var(--bad)' }}
                disabled={busy}
                onClick={() => removeHead(h)}
              >
                delete
              </button>
            </span>
          </div>
        ))}
        {!busy && heads.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            No fee heads yet — add Tuition, Exam fee, Admission and so on below.
          </p>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="code">Code</label>
            <input id="code" placeholder="TUITION" value={form.headCode}
                   disabled={!!form.feeHeadId}
                   onChange={(e) => setForm({ ...form, headCode: e.target.value })} />
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="name">Name</label>
            <input id="name" placeholder="Monthly tuition fee" value={form.headName}
                   onChange={(e) => setForm({ ...form, headName: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="freq">Charged</label>
            <select id="freq" value={form.frequency}
                    onChange={(e) => {
                      const frequency = e.target.value as Frequency;
                      setForm({ ...form, frequency, terms: frequency === 'EXAM' ? (form.terms ?? 2) : null });
                    }}>
              {Object.entries(FREQUENCY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {form.frequency === 'EXAM' && (
            <div style={{ flex: '1 1 170px' }}>
              <label htmlFor="terms">Terms / year</label>
              <select
                id="terms"
                value={String(form.terms ?? 2)}
                onChange={(e) => setForm({ ...form, terms: Number(e.target.value) })}
              >
                <option value="2">2 terms (Half Yearly & Annual)</option>
                <option value="1">1 term / year</option>
                <option value="3">3 terms / year</option>
                <option value="0">Auto (match Exams list)</option>
              </select>
            </div>
          )}
          <div style={{ flex: '0 1 100px' }}>
            <label htmlFor="ord">Order</label>
            <input id="ord" type="number" value={form.sortOrder || ''}
                   onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
          </div>
        </div>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={form.active}
                 onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          In use
        </label>

        <button onClick={saveHead} disabled={busy}>
          {form.feeHeadId ? 'Save fee head' : 'Add fee head'}
        </button>
        {form.feeHeadId && (
          <button className="link" style={{ marginLeft: 14 }}
                  onClick={() => setForm({ ...blank })}>cancel</button>
        )}
      </div>

      <div className="card">
        <h2>Rates</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="cls">Class</label>
            <select id="cls" value={className} onChange={(e) => setClassName(e.target.value)}>
              {[...new Set(classes.map((c) => c.className))].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="yr">Session</label>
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
              <span>Same as Previous session ({prevYear})</span>
            </label>
            {copyableAllCount > 0 && (
              <button
                type="button"
                className="ghost"
                style={{ marginTop: 0 }}
                disabled={busy}
                onClick={() => void copyAllClassesFromPrevious()}
              >
                Copy all classes from {prevYear} ({copyableAllCount})
              </button>
            )}
          </div>
        )}

        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 14, marginBottom: 0 }}>
          A rate is per class, not per section: Class 6 A and Class 6 B are charged the same.
          Leave a box empty and that head is simply not charged to this class.
        </p>

        {heads.filter((h) => h.active !== false).map((h) => (
          <div key={h.feeHeadId} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor={`a-${h.feeHeadId}`}>
                {h.headName}
                <span style={{ opacity: 0.7 }}>
                  {' · '}{FREQUENCY[h.frequency]}
                  {h.frequency === 'EXAM' ? ` (${examTermLabel(h.terms)})` : ''}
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

        <button onClick={saveRates} disabled={busy || !className}>Save rates</button>
        {note && <span style={{ marginLeft: 12, color: 'var(--accent)' }}>{note}</span>}
      </div>
    </div>
  );
}
