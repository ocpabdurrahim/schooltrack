import { Html5Qrcode } from 'html5-qrcode';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { playError, playSuccess, setSoundOn } from '../data/play';
import { useSoundOn } from '../components/SoundSwitch';
import { useAuth } from '../auth';
import { canMarkAttendance, registersFor } from '../data/classteacher';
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
        if (access.kind === 'staff' && access.role !== 'ADMIN' && mine.length) {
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
  const mayUseGate = access.kind === 'staff' && access.role === 'ADMIN';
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
      setLast({ ok: false, message: 'That was refused. Your account may not mark attendance.' });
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
      setLast({ ok: false, message: 'The camera could not be started.' });
      setCamera(false);
    }
  }

  useEffect(() => () => { void reader.current?.stop().catch(() => {}); }, []);

  const tone = !last ? '' : !last.ok ? 'scan-bad' : last.already ? 'scan-late' : 'scan-ok';

  return (
    <div className="wrap">
      <div className="card">
        <h1>Scan attendance</h1>
        <h2>
          {counts.total ? `${counts.present} of ${counts.total} present` : ' '}
          {' · '}
          <Link to="/attendance">mark by hand instead</Link>
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="cls">Section</label>
            <select id="cls" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {mayUseGate && <option value="">— Whole school (gate) —</option>}
              {myClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{c.displayName}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="late">Late after</label>
            <input id="late" type="time" value={lateAfter}
                   onChange={(e) => setLateAfter(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="snd">Sound</label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}>
              <input id="snd" type="checkbox" style={{ width: 'auto' }} checked={sound}
                     onChange={(e) => {
                       setSoundOn(e.target.checked);
                       // so the choice is heard, not just read
                       if (e.target.checked) playSuccess();
                     }} />
              Sounds on this device
            </label>
          </div>
        </div>
      </div>

      <div className="card" style={{ textAlign: 'center' }}>
        <div className={`scan-msg ${tone}`}>
          {last ? last.message : 'Scan a card, or type the number and press Enter.'}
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
          {camera ? 'Stop camera' : 'Use camera'}
        </button>

        <div id="reader" className="scan-cam" style={{ display: camera ? 'block' : 'none' }} />
      </div>

      {noRegisters && (
        <div className="card">
          <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>
            <strong>You are not the class teacher of any section yet.</strong> Scanning
            records attendance, and a register belongs to whoever takes that
            section&rsquo;s first period. An administrator sets that on Classes and
            sections.
          </p>
        </div>
      )}

      {!canMark && !noRegisters && (
        <div className="card">
          <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>
            Scanning records attendance, so it is limited to a section&rsquo;s class
            teacher, or an administrator.
          </p>
        </div>
      )}
    </div>
  );
}
