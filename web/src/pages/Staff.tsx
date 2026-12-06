import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { type StaffRow, STAFF_TYPES, listStaff, saveStaff } from '../data/admin';
import { fileToCardPhoto } from '../data/photoFile';
import { deleteStaffPhoto, getStaffPhoto, saveStaffPhoto } from '../data/photos';
import { basicAfter, effectiveScale, payLine, taka } from '../data/staffscale';

type Form = Omit<StaffRow, 'staffId'> & { staffId?: string };

const blank: Form = {
  fullName: '', designation: '', mobileNo: '', staffStatus: 'ACTIVE', joinDate: '',
  indexNo: '', pdsId: '', fullNameBn: '',
  staffType: undefined, subjectName: '',
  payGrade: '', joinScale: '', payScale: '', increments: 0,
  email: '', address: '', homeDistrict: '',
  dob: '', gender: '', bloodGroup: '', nid: '', bankAccount: '',
};

const STATUS: Record<StaffRow['staffStatus'], string> = {
  ACTIVE: 'Working',
  ON_LEAVE: 'On leave',
  LEFT: 'Left',
};

const TYPE: Record<string, string> = {
  TEACHING: 'Teaching',
  NON_TEACHING: 'Non-teaching',
};

/** A heading inside the form, so twenty fields read as five short groups. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h3 style={{
        margin: '18px 0 2px', fontSize: 13, fontWeight: 700,
        letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--muted)',
      }}>
        {title}
      </h3>
      {children}
    </>
  );
}

const row = { display: 'flex', gap: 12, flexWrap: 'wrap' as const };

export default function Staff() {
  const { access } = useAuth();
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [form, setForm] = useState<Form>({ ...blank });
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  // The photo is held here until the record is saved, so that backing out of
  // a half-filled form leaves nothing behind -- and so that a NEW member of
  // staff has a number to file the picture under by the time it is written.
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);

  const load = () =>
    listStaff()
      .then(setRows)
      .catch(() => setProblem('Could not read the staff list. Only an administrator, ' +
                              'the accounts user or the office may see it.'))
      .finally(() => setBusy(false));

  useEffect(() => { load(); }, []);

  const text = (k: keyof Form) => ({
    value: String(form[k] ?? ''),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }),
  });

  /** Opening a record for editing. Every field is filled from `blank` first,
   *  so a box the record never had still clears properly when it is emptied. */
  async function edit(p: StaffRow) {
    setForm({ ...blank, ...p });
    setProblem('');
    setPhoto(null);
    setPhotoChanged(false);
    setPhotoBusy(true);
    try {
      setPhoto(await getStaffPhoto(p.staffId));
    } catch {
      // A missing photo is not a problem worth a message; the box says "none".
    } finally {
      setPhotoBusy(false);
    }
  }

  function fresh() {
    setForm({ ...blank });
    setProblem('');
    setPhoto(null);
    setPhotoChanged(false);
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    setProblem('');
    try {
      setPhoto(await fileToCardPhoto(file));
      setPhotoChanged(true);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That photo could not be read.');
    } finally {
      setPhotoBusy(false);
      // so that picking the SAME file again after a failure still fires
      if (pick.current) pick.current.value = '';
    }
  }

  async function save() {
    if (!form.fullName.trim()) { setProblem('A staff record needs a name.'); return; }
    setBusy(true);
    setProblem('');
    try {
      const id = await saveStaff(form);

      // After the record, never before: a new member of staff has no number
      // to file a photograph under until the save has handed one back.
      if (photoChanged) {
        const who = access.kind === 'staff' ? access.email : '';
        if (photo) await saveStaffPhoto(id, photo, who);
        else await deleteStaffPhoto(id);
      }

      fresh();
      await load();
    } catch {
      setProblem(
        'That save was refused. Only an administrator may change the staff list.',
      );
      setBusy(false);
    }
  }

  // What the pay fields add up to, worked out as they are typed rather than
  // after a save: a scale and an increment count that produce the wrong basic
  // are worth seeing while the sheet is still in your hand.
  const scale = effectiveScale(form.payScale, form.joinScale);
  const steps = Number(form.increments) || 0;
  const derived = scale ? basicAfter(scale.start, steps, scale.ceiling) : 0;
  const scaleTyped = `${form.payScale ?? ''}${form.joinScale ?? ''}`.trim() !== '';

  return (
    <div className="wrap">
      <div className="card">
        <h1>Staff</h1>
        <h2>{busy ? 'Working…' : `${rows.length} record${rows.length === 1 ? '' : 's'}`}</h2>

        {rows.map((p) => {
          const pay = payLine(p);
          return (
            <div className="row" key={p.staffId}>
              <span style={{ color: 'var(--ink)' }}>
                {p.fullName}
                <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{p.designation}</span>
                {(p.indexNo || pay || p.subjectName) && (
                  <div style={{ color: 'var(--muted)', fontSize: 12.5, marginTop: 2 }}>
                    {[p.indexNo, p.subjectName, pay].filter(Boolean).join('  ·  ')}
                  </div>
                )}
              </span>
              <span style={{ whiteSpace: 'nowrap' }}>
                {p.staffStatus !== 'ACTIVE' && (
                  <span className="pill none" style={{ marginRight: 10 }}>
                    {STATUS[p.staffStatus] ?? p.staffStatus}
                  </span>
                )}
                <button className="link" onClick={() => edit(p)}>edit</button>
              </span>
            </div>
          );
        })}

        {!busy && rows.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>No staff records yet.</p>
        )}
      </div>

      <div className="card">
        <h1>{form.staffId ? `Edit ${form.fullName || 'staff member'}` : 'New staff member'}</h1>
        <h2>
          This is the staff register. Letting someone sign in is a separate step,
          on the Users page.
        </h2>

        <div style={{ ...row, gap: 18, alignItems: 'flex-start' }}>
          <div>
            <label htmlFor="photo">Photo</label>
            <div style={{
              width: 92, height: 115, borderRadius: 8,
              border: '1px dashed var(--line)', overflow: 'hidden',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--muted)', fontSize: 12,
            }}>
              {photo
                ? <img src={photo} alt="" style={{
                    width: '100%', height: '100%', objectFit: 'cover',
                  }} />
                : <span>{photoBusy ? '…' : 'none'}</span>}
            </div>
            <input ref={pick} id="photo" type="file" accept="image/*"
                   style={{ display: 'none' }}
                   onChange={(e) => choose(e.target.files?.[0])} />
            <div style={{ display: 'flex', gap: 10, marginTop: 6, fontSize: 13 }}>
              <button type="button" className="link" onClick={() => pick.current?.click()}
                      disabled={photoBusy}>
                {photo ? 'change' : 'choose'}
              </button>
              {photo && (
                <button type="button" className="link"
                        onClick={() => { setPhoto(null); setPhotoChanged(true); }}>
                  remove
                </button>
              )}
            </div>
          </div>

          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="sn">Full name</label>
            <input id="sn" {...text('fullName')} />

            <label htmlFor="des" style={{ marginTop: 10, display: 'block' }}>Designation</label>
            <input id="des" placeholder="Assistant Teacher" {...text('designation')} />
          </div>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '8px 0 0' }}>
          The photograph is shrunk as it is picked — pick the original, there is no need
          to resize it first. It is kept apart from the record, so the staff list costs
          nothing extra to open.
        </p>

        <Group title="On paper">
          <div style={row}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="idx">Index number</label>
              <input id="idx" placeholder="N9000001" {...text('indexNo')} />
            </div>
            <div style={{ flex: '1 1 140px' }}>
              <label htmlFor="pds">PDS id</label>
              <input id="pds" {...text('pdsId')} />
            </div>
            <div style={{ flex: '1 1 200px' }}>
              <label htmlFor="nbn">Name in Bangla</label>
              <input id="nbn" {...text('fullNameBn')} />
            </div>
          </div>
        </Group>

        <Group title="The job">
          <div style={row}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="sty">Kind of post</label>
              <select id="sty" value={form.staffType ?? ''}
                      onChange={(e) => setForm({
                        ...form,
                        staffType: (e.target.value || undefined) as StaffRow['staffType'],
                      })}>
                <option value="">—</option>
                {STAFF_TYPES.map((t) => <option key={t} value={t}>{TYPE[t]}</option>)}
              </select>
            </div>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="subj">Subject taught</label>
              <input id="subj" placeholder="English" {...text('subjectName')} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="jd">Joined</label>
              <input id="jd" type="date" {...text('joinDate')} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="ss">Status</label>
              <select id="ss" value={form.staffStatus}
                      onChange={(e) => setForm({ ...form, staffStatus: e.target.value as StaffRow['staffStatus'] })}>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            The subject here is for the register and the routine. Which papers a teacher
            may enter <em>marks</em> for is set separately, on the Users page.
          </p>
        </Group>

        <Group title="Pay scale">
          <div style={row}>
            <div style={{ flex: '1 1 110px' }}>
              <label htmlFor="pg">Pay grade</label>
              <input id="pg" placeholder="10" {...text('payGrade')} />
            </div>
            <div style={{ flex: '1 1 170px' }}>
              <label htmlFor="js">Scale on joining</label>
              <input id="js" placeholder="16000-38640" {...text('joinScale')} />
            </div>
            <div style={{ flex: '1 1 170px' }}>
              <label htmlFor="ps">Scale now</label>
              <input id="ps" placeholder="16000-38640" {...text('payScale')} />
            </div>
            <div style={{ flex: '1 1 130px' }}>
              <label htmlFor="inc">Increments</label>
              <input id="inc" type="number" min={0} value={form.increments || ''}
                     onChange={(e) => setForm({ ...form, increments: Number(e.target.value) })} />
            </div>
          </div>

          {scaleTyped && !scale && (
            <p style={{ color: 'var(--warn, #b45309)', fontSize: 13, margin: '6px 0 0' }}>
              That scale could not be read. Write it as <code>16000-38640</code>, or just
              the starting figure.
            </p>
          )}

          {scale && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
              {steps > 0
                ? <>After {steps} increment{steps === 1 ? '' : 's'} on the{' '}
                   {taka(scale.start)} scale, the basic is <strong style={{ color: 'var(--ink)' }}>
                   {taka(derived)}</strong>
                   {scale.ceiling > 0 && derived >= scale.ceiling && ' — the top of the scale'}.</>
                : <>The scale starts at <strong style={{ color: 'var(--ink)' }}>
                   {taka(scale.start)}</strong>
                   {scale.ceiling > 0 && <> and stops at {taka(scale.ceiling)}</>}. Each year of
                   service adds 5%, rounded up to the next ten.</>}
            </p>
          )}

          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            This records the scale; it does not change what anybody is paid. The figures on
            a payslip come from the salary structure, under Payroll.
          </p>
        </Group>

        <Group title="How to reach them">
          <div style={row}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="mob">Mobile</label>
              <input id="mob" {...text('mobileNo')} />
            </div>
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="em">Email</label>
              <input id="em" type="email" placeholder="optional" {...text('email')} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="hd">Home district</label>
              <input id="hd" {...text('homeDistrict')} />
            </div>
          </div>
          <div style={{ ...row, marginTop: 10 }}>
            <div style={{ flex: '1 1 100%' }}>
              <label htmlFor="addr">Address</label>
              <input id="addr" {...text('address')} />
            </div>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            The email is optional and gives nobody a login. An address here is somewhere
            to reach them; access is granted on the Users page, and a staff record without
            an email simply cannot sign in.
          </p>
        </Group>

        <Group title="Personal">
          <div style={row}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="dob">Date of birth</label>
              <input id="dob" type="date" {...text('dob')} />
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <label htmlFor="gen">Gender</label>
              <select id="gen" value={form.gender ?? ''}
                      onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="">—</option>
                <option value="M">Male</option>
                <option value="F">Female</option>
              </select>
            </div>
            <div style={{ flex: '1 1 110px' }}>
              <label htmlFor="bg">Blood group</label>
              <input id="bg" placeholder="B+" {...text('bloodGroup')} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="nid">NID number</label>
              <input id="nid" {...text('nid')} />
            </div>
            <div style={{ flex: '1 1 200px' }}>
              <label htmlFor="bank">Bank account</label>
              <input id="bank" {...text('bankAccount')} />
            </div>
          </div>
        </Group>

        <div style={{ marginTop: 18 }}>
          <button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save staff member'}</button>
          {form.staffId && (
            <button className="link" style={{ marginLeft: 14 }} onClick={fresh}>
              cancel
            </button>
          )}
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
