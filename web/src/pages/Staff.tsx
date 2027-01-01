import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { type StaffRow, STAFF_TYPES, listStaff, saveStaff } from '../data/admin';
import { fileToCardPhoto } from '../data/photoFile';
import { deleteStaffPhoto, getStaffPhoto, saveStaffPhoto } from '../data/photos';
import { basicAfter, effectiveScale, payLine, taka } from '../data/staffscale';
import { bi, fmtMoney, fmtNum, subjectDisplayName, tr, useLang } from '../i18n';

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
  const lang = useLang();
  const { access } = useAuth();
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [form, setForm] = useState<Form>({ ...blank });
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  const statusLabel: Record<StaffRow['staffStatus'], string> = {
    ACTIVE: bi(STATUS.ACTIVE, 'কর্মরত', lang),
    ON_LEAVE: bi(STATUS.ON_LEAVE, 'ছুটিতে', lang),
    LEFT: bi(STATUS.LEFT, 'বিদায় নিয়েছেন', lang),
  };

  const typeLabel: Record<string, string> = {
    TEACHING: bi(TYPE.TEACHING, 'শিক্ষক', lang),
    NON_TEACHING: bi(TYPE.NON_TEACHING, 'কর্মচারী', lang),
  };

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
      .catch(() => setProblem(bi(
        'Could not read the staff list. Only an administrator, the accounts user or the office may see it.',
        'শিক্ষক ও কর্মচারীদের তালিকা পড়া যায়নি। কেবল অ্যাডমিন, হিসাবরক্ষক বা অফিস সহকারী এটি দেখতে পারেন।',
        lang,
      )))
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
      setProblem(lang === 'bn' ? 'ছবিটি পড়া যায়নি।' : e instanceof Error ? e.message : 'That photo could not be read.');
    } finally {
      setPhotoBusy(false);
      // so that picking the SAME file again after a failure still fires
      if (pick.current) pick.current.value = '';
    }
  }

  async function save() {
    if (!form.fullName.trim()) {
      setProblem(bi('A staff record needs a name.', 'শিক্ষক বা কর্মচারীর নাম দিন।', lang));
      return;
    }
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
      setProblem(bi(
        'That save was refused. Only an administrator may change the staff list.',
        'সংরক্ষণ সম্ভব হয়নি। কেবল অ্যাডমিন শিক্ষক ও কর্মচারীদের তালিকা পরিবর্তন করতে পারেন।',
        lang,
      ));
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
        <h1>{tr('Staff', lang)}</h1>
        <h2>
          {busy
            ? tr('Working…', lang)
            : bi(`${rows.length} record${rows.length === 1 ? '' : 's'}`, `${fmtNum(rows.length, lang)} জন`, lang)}
        </h2>

        {rows.map((p) => {
          const pay = payLine(p);
          const subj = p.subjectName ? subjectDisplayName(p.subjectName, lang) : '';
          const payShown = lang === 'bn' && pay
            ? fmtNum(
              pay
                .replace(/Grade\s+/g, 'গ্রেড ')
                .replace(/\s+scale/g, ' স্কেল')
                .replace(/(\d+)\s+increments?/g, '$1 ইনক্রিমেন্ট')
                .replace(/basic\s+/g, 'মূল বেতন '),
              'bn',
            )
            : pay;
          return (
            <div className="row" key={p.staffId}>
              <span style={{ color: 'var(--ink)' }}>
                {lang === 'bn' && p.fullNameBn ? p.fullNameBn : p.fullName}
                <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{p.designation}</span>
                {(p.indexNo || payShown || subj) && (
                  <div style={{ color: 'var(--muted)', fontSize: 12.5, marginTop: 2 }}>
                    {[p.indexNo, subj, payShown].filter(Boolean).join('  ·  ')}
                  </div>
                )}
              </span>
              <span style={{ whiteSpace: 'nowrap' }}>
                {p.staffStatus !== 'ACTIVE' && (
                  <span className="pill none" style={{ marginRight: 10 }}>
                    {statusLabel[p.staffStatus] ?? p.staffStatus}
                  </span>
                )}
                <button className="link" onClick={() => edit(p)}>{tr('edit', lang)}</button>
              </span>
            </div>
          );
        })}

        {!busy && rows.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi('No staff records yet.', 'এখনো কোনো শিক্ষক বা কর্মচারীর তথ্য নেই।', lang)}
          </p>
        )}
      </div>

      <div className="card">
        <h1>
          {form.staffId
            ? bi(`Edit ${form.fullName || 'staff member'}`, `${form.fullNameBn || form.fullName || 'কর্মকর্তা/কর্মচারী'} সম্পাদনা`, lang)
            : bi('New staff member', 'নতুন শিক্ষক বা কর্মচারী', lang)}
        </h1>
        <h2>
          {bi(
            'This is the staff register. Letting someone sign in is a separate step, on the Users page.',
            'এটি শিক্ষক ও কর্মচারীদের মূল নিবন্ধন। কাউকে সাইন-ইন করার অনুমতি দেওয়া আলাদা ধাপ, যা “ব্যবহারকারী ও অ্যাক্সেস” পাতায় করা হয়।',
            lang,
          )}
        </h2>

        <div style={{ ...row, gap: 18, alignItems: 'flex-start' }}>
          <div>
            <label htmlFor="photo">{bi('Photo', 'ছবি', lang)}</label>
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
                : <span>{photoBusy ? '…' : bi('none', 'নেই', lang)}</span>}
            </div>
            <input ref={pick} id="photo" type="file" accept="image/*"
                   style={{ display: 'none' }}
                   onChange={(e) => choose(e.target.files?.[0])} />
            <div style={{ display: 'flex', gap: 10, marginTop: 6, fontSize: 13 }}>
              <button type="button" className="link" onClick={() => pick.current?.click()}
                      disabled={photoBusy}>
                {photo ? bi('change', 'পরিবর্তন', lang) : bi('choose', 'ছবি দিন', lang)}
              </button>
              {photo && (
                <button type="button" className="link"
                        onClick={() => { setPhoto(null); setPhotoChanged(true); }}>
                  {tr('remove', lang)}
                </button>
              )}
            </div>
          </div>

          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="sn">{bi('Full name', 'পূর্ণ নাম (ইংরেজি)', lang)}</label>
            <input id="sn" {...text('fullName')} />

            <label htmlFor="des" style={{ marginTop: 10, display: 'block' }}>{bi('Designation', 'পদবি', lang)}</label>
            <input id="des" placeholder={bi('Assistant Teacher', 'সহকারী শিক্ষক', lang)} {...text('designation')} />
          </div>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '8px 0 0' }}>
          {bi(
            'The photograph is shrunk as it is picked — pick the original, there is no need to resize it first. It is kept apart from the record, so the staff list costs nothing extra to open.',
            'ছবি নির্বাচনের সাথে সাথেই প্রয়োজনীয় আকারে ছোট হয়ে যাবে — আগে থেকে রিসাইজ করার দরকার নেই। এটি মূল রেকর্ডের বাইরে সংরক্ষিত থাকে, তাই তালিকা খুলতে বাড়তি সময় লাগে না।',
            lang,
          )}
        </p>

        <Group title={bi('On paper', 'দাপ্তরিক তথ্য', lang)}>
          <div style={row}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="idx">{bi('Index number', 'ইনডেক্স নম্বর', lang)}</label>
              <input id="idx" placeholder="N9000001" {...text('indexNo')} />
            </div>
            <div style={{ flex: '1 1 140px' }}>
              <label htmlFor="pds">{bi('PDS id', 'পিডিএস আইডি', lang)}</label>
              <input id="pds" {...text('pdsId')} />
            </div>
            <div style={{ flex: '1 1 200px' }}>
              <label htmlFor="nbn">{bi('Name in Bangla', 'বাংলায় নাম', lang)}</label>
              <input id="nbn" {...text('fullNameBn')} />
            </div>
          </div>
        </Group>

        <Group title={bi('The job', 'চাকরি সংক্রান্ত', lang)}>
          <div style={row}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="sty">{bi('Kind of post', 'পদের ধরন', lang)}</label>
              <select id="sty" value={form.staffType ?? ''}
                      onChange={(e) => setForm({
                        ...form,
                        staffType: (e.target.value || undefined) as StaffRow['staffType'],
                      })}>
                <option value="">—</option>
                {STAFF_TYPES.map((t) => <option key={t} value={t}>{typeLabel[t]}</option>)}
              </select>
            </div>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="subj">{bi('Subject taught', 'পাঠদানের বিষয়', lang)}</label>
              <input id="subj" placeholder={bi('English', 'ইংরেজি', lang)} {...text('subjectName')} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="jd">{bi('Joined', 'যোগদানের তারিখ', lang)}</label>
              <input id="jd" type="date" {...text('joinDate')} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="ss">{tr('Status', lang)}</label>
              <select id="ss" value={form.staffStatus}
                      onChange={(e) => setForm({ ...form, staffStatus: e.target.value as StaffRow['staffStatus'] })}>
                {Object.keys(STATUS).map((k) => (
                  <option key={k} value={k}>{statusLabel[k as StaffRow['staffStatus']]}</option>
                ))}
              </select>
            </div>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            {bi(
              'The subject here is for the register and the routine. Which papers a teacher may enter marks for is set separately, on the Users page.',
              'এখানের বিষয়টি নিবন্ধন ও ক্লাস রুটিনের জন্য। কোনো শিক্ষক কোন বিষয়ের নম্বর এন্ট্রি করতে পারবেন, তা আলাদাভাবে “ব্যবহারকারী ও অ্যাক্সেস” পাতায় ঠিক করা হয়।',
              lang,
            )}
          </p>
        </Group>

        <Group title={bi('Pay scale', 'বেতন স্কেল', lang)}>
          <div style={row}>
            <div style={{ flex: '1 1 110px' }}>
              <label htmlFor="pg">{bi('Pay grade', 'বেতন গ্রেড', lang)}</label>
              <input id="pg" placeholder={fmtNum('10', lang)} {...text('payGrade')} />
            </div>
            <div style={{ flex: '1 1 170px' }}>
              <label htmlFor="js">{bi('Scale on joining', 'যোগদানকালীন স্কেল', lang)}</label>
              <input id="js" placeholder="16000-38640" {...text('joinScale')} />
            </div>
            <div style={{ flex: '1 1 170px' }}>
              <label htmlFor="ps">{bi('Scale now', 'বর্তমান স্কেল', lang)}</label>
              <input id="ps" placeholder="16000-38640" {...text('payScale')} />
            </div>
            <div style={{ flex: '1 1 130px' }}>
              <label htmlFor="inc">{bi('Increments', 'ইনক্রিমেন্ট', lang)}</label>
              <input id="inc" type="number" min={0} value={form.increments || ''}
                     onChange={(e) => setForm({ ...form, increments: Number(e.target.value) })} />
            </div>
          </div>

          {scaleTyped && !scale && (
            <p style={{ color: 'var(--warn, #b45309)', fontSize: 13, margin: '6px 0 0' }}>
              {bi(
                <>That scale could not be read. Write it as <code>16000-38640</code>, or just the starting figure.</> as unknown as string,
                '',
                'en',
              ) && lang === 'bn'
                ? <>স্কেলটি পড়া যায়নি। <code>16000-38640</code> এভাবে লিখুন, অথবা শুধু শুরুর অঙ্কটি দিন।</>
                : <>That scale could not be read. Write it as <code>16000-38640</code>, or just the starting figure.</>}
            </p>
          )}

          {scale && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
              {lang === 'bn' ? (
                steps > 0
                  ? <>{fmtMoney(scale.start, 'bn')} স্কেলে {fmtNum(steps, 'bn')}টি ইনক্রিমেন্টের পর মূল বেতন{' '}
                    <strong style={{ color: 'var(--ink)' }}>{fmtMoney(derived, 'bn')}</strong>
                    {scale.ceiling > 0 && derived >= scale.ceiling && ' — স্কেলের সর্বোচ্চ সীমা'}।</>
                  : <>এই স্কেলের শুরু <strong style={{ color: 'var(--ink)' }}>{fmtMoney(scale.start, 'bn')}</strong>
                    {scale.ceiling > 0 && <> এবং সর্বোচ্চ সীমা {fmtMoney(scale.ceiling, 'bn')}</>}। প্রতি বছরের চাকরিতে ৫% হারে যোগ হয়ে পরবর্তী ১০-এর গুণিতকে উন্নীত হয়।</>
              ) : (
                steps > 0
                  ? <>After {steps} increment{steps === 1 ? '' : 's'} on the{' '}
                    {taka(scale.start)} scale, the basic is <strong style={{ color: 'var(--ink)' }}>
                    {taka(derived)}</strong>
                    {scale.ceiling > 0 && derived >= scale.ceiling && ' — the top of the scale'}.</>
                  : <>The scale starts at <strong style={{ color: 'var(--ink)' }}>
                    {taka(scale.start)}</strong>
                    {scale.ceiling > 0 && <> and stops at {taka(scale.ceiling)}</>}. Each year of
                    service adds 5%, rounded up to the next ten.</>
              )}
            </p>
          )}

          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            {bi(
              'This records the scale; it does not change what anybody is paid. The figures on a payslip come from the salary structure, under Payroll.',
              'এখানে শুধু স্কেলের তথ্য সংরক্ষণ করা হয়; এতে প্রকৃত বেতন পরিবর্তিত হয় না। পে-স্লিপের হিসাব “বেতন কাঠামো” অংশ থেকে নির্ধারিত হয়।',
              lang,
            )}
          </p>
        </Group>

        <Group title={bi('How to reach them', 'যোগাযোগের তথ্য', lang)}>
          <div style={row}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="mob">{tr('Mobile', lang)}</label>
              <input id="mob" {...text('mobileNo')} />
            </div>
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="em">{bi('Email', 'ইমেইল', lang)}</label>
              <input id="em" type="email" placeholder={bi('optional', 'ঐচ্ছিক', lang)} {...text('email')} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="hd">{bi('Home district', 'নিজ জেলা', lang)}</label>
              <input id="hd" {...text('homeDistrict')} />
            </div>
          </div>
          <div style={{ ...row, marginTop: 10 }}>
            <div style={{ flex: '1 1 100%' }}>
              <label htmlFor="addr">{bi('Address', 'ঠিকানা', lang)}</label>
              <input id="addr" {...text('address')} />
            </div>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            {bi(
              'The email is optional and gives nobody a login. An address here is somewhere to reach them; access is granted on the Users page, and a staff record without an email simply cannot sign in.',
              'ইমেইল দেওয়া ঐচ্ছিক এবং এতে স্বয়ংক্রিয়ভাবে লগইন তৈরি হয় না। সাইন-ইন করার অনুমতি “ব্যবহারকারী ও অ্যাক্সেস” পাতায় দেওয়া হয়; ইমেইল ছাড়া কেউ সাইন-ইন করতে পারবেন না।',
              lang,
            )}
          </p>
        </Group>

        <Group title={bi('Personal', 'ব্যক্তিগত তথ্য', lang)}>
          <div style={row}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="dob">{bi('Date of birth', 'জন্ম তারিখ', lang)}</label>
              <input id="dob" type="date" {...text('dob')} />
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <label htmlFor="gen">{tr('Gender', lang)}</label>
              <select id="gen" value={form.gender ?? ''}
                      onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="">—</option>
                <option value="M">{bi('Male', 'পুরুষ', lang)}</option>
                <option value="F">{bi('Female', 'মহিলা', lang)}</option>
              </select>
            </div>
            <div style={{ flex: '1 1 110px' }}>
              <label htmlFor="bg">{tr('Blood Group', lang)}</label>
              <input id="bg" placeholder="B+" {...text('bloodGroup')} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="nid">{bi('NID number', 'জাতীয় পরিচয়পত্র (NID)', lang)}</label>
              <input id="nid" {...text('nid')} />
            </div>
            <div style={{ flex: '1 1 200px' }}>
              <label htmlFor="bank">{bi('Bank account', 'ব্যাংক হিসাব নম্বর', lang)}</label>
              <input id="bank" {...text('bankAccount')} />
            </div>
          </div>
        </Group>

        <div style={{ marginTop: 18 }}>
          <button onClick={save} disabled={busy}>
            {busy ? tr('Saving…', lang) : bi('Save staff member', 'তথ্য সংরক্ষণ করুন', lang)}
          </button>
          {form.staffId && (
            <button className="link" style={{ marginLeft: 14 }} onClick={fresh}>
              {tr('Cancel', lang)}
            </button>
          )}
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
