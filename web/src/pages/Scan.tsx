import { isAdminRole } from '../data/roles';
﻿import { Html5Qrcode } from 'html5-qrcode';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { playError, playSuccess, setSoundOn } from '../data/play';
import { useSoundOn } from '../components/SoundSwitch';
import { useAuth } from '../auth';
import { canMarkAttendance, registersFor } from '../data/classteacher';
import { bi, fmtNum, tr, trClassName, useLang } from '../i18n';
import {
  type SchoolClass, type ScanResult,
  listClasses, loadRegister, openSession, scan, todayInDhaka,
} from '../data/attendance';

/**
 * Gate scanning. Two input paths:
 *   - a handheld scanner is a keyboard: it types the code and presses Enter
 *   - or the camera, for a phone
 * Both end in the same scan() call.
 *
 * Leave Section empty for GATE MODE: any student's card is accepted and
 * recorded against their own class.
 */
export default function Scan() {
  const lang = useLang();
  const trClassLabel = (lbl: string) => {
    const idx = lbl.indexOf(' - ');
    return idx > -1 ? `${trClassName(lbl.slice(0, idx), lang)} - ${lbl.slice(idx + 3)}` : trClassName(lbl, lang);
  };
  const { access } = useAuth();
  const email = 'email' in access ? access.email : '';

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classId, setClassId] = useState('');
  const [date] = useState(todayInDhaka());
  const [lateAfter, setLateAfter] = useState('');
  const [code, setCode] = useState('');
  const [last, setLast] = useState<ScanResult | null>(null);
  const [counts, setCounts] = useState({ present: 0, total: 0 });
  const [camera, setCamera] = useState(false);
  // Remembered per device, not per account: the gate laptop wants the bell,
  // the head's own browser in a quiet office may not. Read through the hook
  // rather than held in this screen's own state, because the same switch is
  // in the bar at the top of this very page -- two copies of one setting
  // disagree the moment either is used.
  const sound = useSoundOn();

  const inputRef = useRef<HTMLInputElement>(null);
  const reader = useRef<Html5Qrcode | null>(null);
  const recent = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  useEffect(() => {
    listClasses()
      .then((c) => {
        setClasses(c);
        // A class teacher opens on their own section. An admin keeps the gate.
        const mine = registersFor(access, c);
        if (access.kind === 'staff' && !isAdminRole(access.role) && mine.length) {
          setClassId(mine[0].classId);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * THE RULE IS THE CONTROL -- `marksAttendanceFor()` in firestore.rules
   * refuses the mark. This only keeps a class teacher from standing at the
   * gate scanning cards that would every one be refused.
   *
   * THE GATE IS AN ADMIN'S. "Whole school" scans whoever walks up, which
   * under this rule means whoever walks up from the one section a class
   * teacher may mark -- so for them it is not a gate at all, and offering it
   * would only produce refusals card after card.
   */
  const myClasses = registersFor(access, classes);
  const mayUseGate = access.kind === 'staff' && isAdminRole(access.role);
  const chosen = classes.find((c) => c.classId === classId);
  const canMark = classId === ''
    ? mayUseGate
    : canMarkAttendance(access, chosen);
  const noRegisters =
    access.kind === 'staff' && access.role === 'TEACHER' && !myClasses.length;

  // The section can leave the list while the page is open.
  useEffect(() => {
    if (mayUseGate || !myClasses.length) return;
    if (!myClasses.some((c) => c.classId === classId)) {
      setClassId(myClasses[0].classId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myClasses.map((c) => c.classId).join(','), classId, mayUseGate]);
  useEffect(() => { void tally(); /* eslint-disable-next-line */ }, [classId]);
  useEffect(() => { inputRef.current?.focus(); }, [last]);

  async function tally() {
    try {
      const rows = await loadRegister(classId || null, date);
      setCounts({
        present: rows.filter((r) => r.status === 'P' || r.status === 'L').length,
        total: rows.length,
      });
    } catch { /* the banner below already reports failures that matter */ }
  }

  async function handle(raw: string) {
    if (!raw.trim() || !canMark) return;
    try {
      await openSession(date, email);
      const result = await scan(raw, classId || null, date, email, lateAfter || undefined);
      setLast(result);
      (result.ok ? playSuccess : playError)();
      if (result.ok && !result.already) void tally();
    } catch {
      setLast({ ok: false, message: bi('That was refused. Your account may not mark attendance.', 'অনুমতি দেওয়া হয়নি। আপনার অ্যাকাউন্ট দিয়ে হাজিরা দেওয়া যাবে না।', lang) });
      playError();
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const v = code;
    setCode('');
    void handle(v);
  }

  async function toggleCamera() {
    if (camera) {
      await reader.current?.stop().catch(() => {});
      reader.current?.clear();
      reader.current = null;
      setCamera(false);
      return;
    }
    setCamera(true);
    reader.current = new Html5Qrcode('reader');
    try {
      await reader.current.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: 220 },
        (text) => {
          // A camera decodes the same card many times a second. Without this
          // one student would be "already marked" a dozen times per visit.
          const now = Date.now();
          if (text === recent.current.code && now - recent.current.at < 2500) return;
          recent.current = { code: text, at: now };
          void handle(text);
        },
        () => {},
      );
    } catch {
      setLast({ ok: false, message: bi('The camera could not be started.', 'ক্যামেরা চালু করা যায়নি।', lang) });
      setCamera(false);
    }
  }

  useEffect(() => () => { void reader.current?.stop().catch(() => {}); }, []);

  const tone = !last ? '' : !last.ok ? 'scan-bad' : last.already ? 'scan-late' : 'scan-ok';

  return (
    <div className="wrap">
      <div className="card">
        <h1>{bi('Scan attendance', 'উপস্থিতি স্ক্যান', lang)}</h1>
        <h2>
          {counts.total ? bi(`${counts.present} of ${counts.total} present`, `${fmtNum(counts.total, lang)} জনের মধ্যে ${fmtNum(counts.present, lang)} জন উপস্থিত`, lang) : ' '}
          {' · '}
          <Link to="/attendance">{bi('mark by hand instead', 'হাতে হাজিরা নিন', lang)}</Link>
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="cls">{tr('Section', lang)}</label>
            <select id="cls" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {mayUseGate && <option value="">{bi('— Whole school (gate) —', '— সম্পূর্ণ বিদ্যালয় (গেট) —', lang)}</option>}
              {myClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassLabel(c.displayName)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="late">{bi('Late after', 'বিলম্ব ধরা হবে', lang)}</label>
            <input id="late" type="time" value={lateAfter}
                   onChange={(e) => setLateAfter(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="snd">{bi('Sound', 'শব্দ', lang)}</label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}>
              <input id="snd" type="checkbox" style={{ width: 'auto' }} checked={sound}
                     onChange={(e) => {
                       setSoundOn(e.target.checked);
                       // so the choice is heard, not just read
                       if (e.target.checked) playSuccess();
                     }} />
              {bi('Sounds on this device', 'এই ডিভাইসে শব্দ চালু', lang)}
            </label>
          </div>
        </div>
      </div>

      <div className="card" style={{ textAlign: 'center' }}>
        <div className={`scan-msg ${tone}`}>
          {last ? tr(last.message, lang) : bi('Scan a card, or type the number and press Enter.', 'কার্ড স্ক্যান করুন, অথবা নম্বর লিখে Enter চাপুন।', lang)}
        </div>

        <form onSubmit={submit}>
          <input
            ref={inputRef}
            className="scan-input"
            value={code}
            autoComplete="off"
            disabled={!canMark}
            placeholder="SMS-STU-76"
            onChange={(e) => setCode(e.target.value)}
            style={{ marginTop: 14 }}
          />
        </form>

        <button onClick={() => void toggleCamera()} disabled={!canMark} style={{ marginTop: 14 }}>
          {camera ? bi('Stop camera', 'ক্যামেরা বন্ধ করুন', lang) : bi('Use camera', 'ক্যামেরা ব্যবহার করুন', lang)}
        </button>

        <div id="reader" className="scan-cam" style={{ display: camera ? 'block' : 'none' }} />
      </div>

      {noRegisters && (
        <div className="card">
          <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>
            <strong>{bi('You are not the class teacher of any section yet.', 'আপনি এখনো কোনো শাখার শ্রেণি শিক্ষক নন।', lang)}</strong>{' '}
            {bi('Scanning records attendance, and a register belongs to whoever takes that section’s first period. An administrator sets that on Classes and sections.', 'স্ক্যানের মাধ্যমে হাজিরা নথিভুক্ত হয়, এবং হাজিরা খাতা শাখার প্রথম পিরিয়ডের শিক্ষকের দায়িত্বে থাকে। অ্যাডমিন শ্রেণি ও শাখা থেকে তা নির্ধারণ করেন।', lang)}
          </p>
        </div>
      )}

      {!canMark && !noRegisters && (
        <div className="card">
          <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>
            {bi('Scanning records attendance, so it is limited to a section’s class teacher, or an administrator.', 'স্ক্যানের মাধ্যমে হাজিরা নথিভুক্ত হয়, তাই এটি শাখার শ্রেণি শিক্ষক বা অ্যাডমিনের মধ্যেই সীমাবদ্ধ।', lang)}
          </p>
        </div>
      )}
    </div>
  );
}
