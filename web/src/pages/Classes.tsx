﻿import { useEffect, useState } from 'react';
import {
  type ClassRow, type MemberRow,
  classIdFor, classUse, listAllClasses, listMembers, removeClass, saveClass,
} from '../data/admin';
import { classTeacherName } from '../data/classteacher';
import { type ClassUse, canRemoveClass } from '../data/classuse';
import { bi, fmtNum, tr, trClassName, useLang } from '../i18n';

const blank = { className: '', section: '', sortOrder: 0, active: true, classTeacher: '' };

export default function Classes() {
  const lang = useLang();
  const [rows, setRows] = useState<ClassRow[]>([]);
  /**
   * The staff list, only to offer names and show them. An ADMIN may be a
   * class teacher too -- in a school this size the head often takes a first
   * period -- so the list is not narrowed to TEACHER. What the choice MEANS
   * still differs by role: a teacher gets their own register and nothing
   * else, while an admin could always take any of them.
   */
  const [staff, setStaff] = useState<MemberRow[]>([]);
  const [editing, setEditing] = useState<ClassRow | null>(null);
  const [form, setForm] = useState({ ...blank });
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  /** The section being removed, once it has been checked and found removable. */
  const [removing, setRemoving] = useState<{ row: ClassRow; warning: string } | null>(null);
  /**
   * Why a section will not go — its own state, not `problem`.
   *
   * `problem` belongs to the form below and is rendered there; sharing it put
   * "this section still has 5 students" under the Save button as well as
   * beside the section it was about.
   */
  const [blocked, setBlocked] = useState('');
  const [checking, setChecking] = useState('');

  const load = () =>
    listAllClasses()
      .then(setRows)
      .catch(() => setProblem(bi('Could not read the classes.', 'শ্রেণি ও শাখার তালিকা পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));

  // Separate from load(): a refused staff read must not stop the class list
  // from appearing, and only the picker needs it.
  useEffect(() => { listMembers().then(setStaff).catch(() => setStaff([])); }, []);

  useEffect(() => { load(); }, []);

  // The id is derived from the name while adding, and frozen once saved: the
  // attendance marks and every student point at it by id, and renaming a
  // section must not strand that history.
  const newId = classIdFor(form.className, form.section);

  function startEdit(c: ClassRow) {
    setEditing(c);
    setForm({
      className: c.className,
      section: c.section,
      sortOrder: c.sortOrder ?? 0,
      active: c.active !== false,
      classTeacher: c.classTeacher ?? '',
    });
    setProblem('');
  }

  function startNew() {
    setEditing(null);
    setForm({ ...blank, sortOrder: (rows.at(-1)?.sortOrder ?? 0) + 1 });
    setProblem('');
  }

  const classLabel = (c: Pick<ClassRow, 'className' | 'section' | 'displayName'>) => {
    if (lang === 'en') return c.displayName;
    const base = trClassName(c.className, 'bn');
    return c.section ? `${base} - ${c.section}` : base;
  };

  function formatRemovalReasonBn(use: ClassUse): string {
    const parts: string[] = [];
    if (use.students > 0) parts.push(`${fmtNum(use.students, 'bn')} জন শিক্ষার্থী`);
    if (use.results > 0) parts.push(`${fmtNum(use.results, 'bn')}টি ফলাফল`);
    if (use.attendance > 0) parts.push(`${fmtNum(use.attendance, 'bn')}টি উপস্থিতি`);
    if (use.routine > 0) parts.push(`${fmtNum(use.routine, 'bn')}টি পরীক্ষার রুটিন এন্ট্রি`);
    const joined = parts.length <= 1
      ? parts[0] ?? ''
      : `${parts.slice(0, -1).join(', ')} এবং ${parts[parts.length - 1]}`;
    return `এই শাখায় এখনো ${joined} রয়েছে। এটি মুছে ফেললে সেগুলো অস্তিত্বহীন শাখার সাথে যুক্ত হয়ে পড়বে। এর বদলে "চালু রয়েছে" টিকটি তুলে দিন — তাহলে এটি তালিকা থেকে সরে যাবে, কিন্তু পুরোনো সব তথ্য ঠিক থাকবে।`;
  }

  /**
   * Asks what still points at the section before offering to remove it.
   *
   * Nothing is deleted here: this only reads. A section that is in use says
   * so and says what to do instead, and one that is free asks to be
   * confirmed — because a class is removed about once, and a mis-click that
   * takes one out is a class the office has to notice is missing.
   */
  async function check(c: ClassRow) {
    setProblem(''); setBlocked(''); setRemoving(null); setChecking(c.classId);
    try {
      const use = await classUse(c.classId);
      const lastOfItsName = !rows.some(
        (r) => r.classId !== c.classId && r.className.trim() === c.className.trim(),
      );
      const verdict = canRemoveClass(use, lastOfItsName);
      if (verdict.ok) {
        const warningBn = verdict.warning
          ? 'এটি এই শ্রেণির একমাত্র শাখা। বিষয়সমূহ ও ফি কাঠামো শাখা নয়, শ্রেণির নামের সাথে যুক্ত থাকে; তাই নতুন কোনো শাখা যোগ না হওয়া পর্যন্ত সেগুলো শাখাবিহীন একটি শ্রেণির নামে থেকে যাবে।'
          : '';
        setRemoving({ row: c, warning: lang === 'bn' ? warningBn : verdict.warning });
      } else {
        setBlocked(lang === 'bn' ? formatRemovalReasonBn(use) : verdict.reason);
      }
    } catch {
      setBlocked(bi(
        'Could not check that section. Only an administrator may change the class list.',
        'শাখাটি যাচাই করা যায়নি। কেবল অ্যাডমিন শ্রেণির তালিকা পরিবর্তন করতে পারেন।',
        lang,
      ));
    } finally {
      setChecking('');
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true); setBlocked('');
    try {
      await removeClass(removing.row.classId);
      setRemoving(null);
      if (editing?.classId === removing.row.classId) {
        setEditing(null);
        setForm({ ...blank });
      }
      await load();
    } catch {
      setBlocked(bi(
        'That removal was refused. Only an administrator may change the class list.',
        'মুছে ফেলা সম্ভব হয়নি। কেবল অ্যাডমিন শ্রেণির তালিকা পরিবর্তন করতে পারেন।',
        lang,
      ));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!form.className.trim()) {
      setProblem(bi('A class needs a name.', 'শ্রেণির একটি নাম দিন।', lang));
      return;
    }
    const classId = editing?.classId ?? newId;
    if (!editing && rows.some((r) => r.classId === classId)) {
      setProblem(bi(
        `There is already a class/section with the id ${classId}.`,
        `${classId} আইডি-সহ একটি শ্রেণি/শাখা ইতিমধ্যেই রয়েছে।`,
        lang,
      ));
      return;
    }

    setBusy(true);
    setProblem('');
    try {
      await saveClass({ classId, ...form });
      setEditing(null);
      setForm({ ...blank });
      await load();
    } catch {
      setProblem(bi(
        'That save was refused. Only an administrator may change the class list.',
        'সংরক্ষণ সম্ভব হয়নি। কেবল অ্যাডমিন শ্রেণির তালিকা পরিবর্তন করতে পারেন।',
        lang,
      ));
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Classes and sections', lang)}</h1>
        <h2>
          {busy
            ? tr('Working…', lang)
            : bi(`${rows.length} section${rows.length === 1 ? '' : 's'}`, `${fmtNum(rows.length, lang)}টি শাখা`, lang)}
        </h2>

        {rows.map((c) => {
          const ctName = classTeacherName(c, staff);
          return (
            <div className="row" key={c.classId}>
              <span style={{ color: 'var(--ink)' }}>
                {classLabel(c)}
                {c.active === false && (
                  <span className="pill none" style={{ marginLeft: 8 }}>{bi('retired', 'বন্ধ রয়েছে', lang)}</span>
                )}
                {/*
                  Named or not is worth seeing at a glance: an unnamed section
                  is one whose register only an administrator can take.
                */}
                <span style={{ display: 'block', fontSize: 13, color: 'var(--muted)' }}>
                  {ctName
                    ? bi(`Class teacher: ${ctName}`, `শ্রেণি শিক্ষক: ${ctName}`, lang)
                    : bi(
                      'No class teacher — only an administrator can take this register',
                      'শ্রেণি শিক্ষক নির্ধারিত নেই — কেবল অ্যাডমিন এই হাজিরা নিতে পারবেন',
                      lang,
                    )}
                </span>
              </span>
              <span>
                <code style={{ color: 'var(--muted)', marginRight: 12 }}>{c.classId}</code>
                <button className="link" onClick={() => startEdit(c)}>{tr('edit', lang)}</button>
                <button className="link" style={{ marginLeft: 10 }} disabled={busy || checking !== ''}
                        onClick={() => check(c)}>
                  {checking === c.classId ? bi('checking…', 'যাচাই হচ্ছে…', lang) : tr('remove', lang)}
                </button>
              </span>
            </div>
          );
        })}

        {!busy && rows.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi(
              'No sections yet. Add the first one below — students cannot be added until a section exists to put them in.',
              'এখনো কোনো শাখা যোগ করা হয়নি। নিচে প্রথমটি যোগ করুন — শাখা তৈরি না হলে শিক্ষার্থী ভর্তি করা যাবে না।',
              lang,
            )}
          </p>
        )}

        <button onClick={startNew} disabled={busy}>{bi('Add a section', 'নতুন শাখা যোগ করুন', lang)}</button>

        {/*
          Removal is two steps on purpose. The first reads what points at the
          section and refuses if anything does; this is the second, and it
          names the section in full rather than saying "are you sure", because
          "are you sure" is read as "press yes".
        */}
        {removing && (
          <div className="callout bad" style={{ marginTop: 14 }}>
            <p style={{ marginTop: 0 }}>
              <strong>{bi(`Remove ${classLabel(removing.row)}?`, `${classLabel(removing.row)} মুছে ফেলবেন?`, lang)}</strong>{' '}
              {bi(
                'Nothing points at it — no students, no marks, no attendance — so it can go. This cannot be undone, and the section would have to be added again by hand.',
                'এর অধীনে কোনো শিক্ষার্থী, নম্বর বা উপস্থিতি নেই — তাই এটি মুছে ফেলা যাবে। এটি আর ফেরানো যাবে না; প্রয়োজনে পরে আবার হাতে তৈরি করতে হবে।',
                lang,
              )}
            </p>
            {removing.warning && (
              <p style={{ fontSize: 13 }}>{removing.warning}</p>
            )}
            <button onClick={remove} disabled={busy}>
              {busy
                ? bi('Removing…', 'মুছে ফেলা হচ্ছে…', lang)
                : bi(`Yes, remove ${classLabel(removing.row)}`, `হ্যাঁ, ${classLabel(removing.row)} মুছে ফেলুন`, lang)}
            </button>
            <button className="link" style={{ marginLeft: 14 }}
                    onClick={() => setRemoving(null)}>
              {bi('keep it', 'রেখে দিন', lang)}
            </button>
          </div>
        )}

        {blocked && <div className="err">{blocked}</div>}
      </div>

      <div className="card">
        <h1>
          {editing
            ? bi(`Edit ${classLabel(editing)}`, `${classLabel(editing)} সম্পাদনা`, lang)
            : bi('New section', 'নতুন শাখা', lang)}
        </h1>
        <h2>{editing ? editing.classId : (newId || bi('the id is made from the name', 'নাম থেকে আইডি তৈরি হবে', lang))}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="cn">{bi('Class name', 'শ্রেণির নাম', lang)}</label>
            <input id="cn" placeholder={bi('Class 6', 'Class 6', lang)} value={form.className}
                   onChange={(e) => setForm({ ...form, className: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="sec">{bi('Section (optional)', 'শাখা (ঐচ্ছিক)', lang)}</label>
            <input id="sec" placeholder={bi('A (leave blank if none)', 'A (না থাকলে খালি রাখুন)', lang)} value={form.section}
                   onChange={(e) => setForm({ ...form, section: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="ord">{bi('Order', 'ক্রম', lang)}</label>
            <input id="ord" type="number" value={form.sortOrder}
                   onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
          </div>
        </div>

        <div style={{ marginTop: 12 }}>
          <label htmlFor="ct">{tr('Class Teacher', lang)}</label>
          <select id="ct" value={form.classTeacher}
                  onChange={(e) => setForm({ ...form, classTeacher: e.target.value })}>
            <option value="">{bi('Nobody yet', 'এখনো কেউ নির্ধারিত নয়', lang)}</option>
            {staff.filter((m) => m.active !== false).map((m) => (
              <option key={m.email} value={m.email}>
                {m.name || m.email}{m.role === 'ADMIN' ? bi(' (admin)', ' (অ্যাডমিন)', lang) : ''}
              </option>
            ))}
          </select>
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '6px 0 0' }}>
            {bi(
              'Whoever takes this section’s first period, and so its attendance. They will be the only teacher who can mark this register — an administrator can always mark it, for the days the class teacher is away.',
              'যিনি এই শাখার প্রথম ক্লাস ও দৈনিক হাজিরা নেবেন। শিক্ষকদের মধ্যে কেবল তিনিই এই হাজিরা নিতে পারবেন — তবে শ্রেণি শিক্ষক অনুপস্থিত থাকলে অ্যাডমিন সবসময়ই হাজিরা নিতে পারবেন।',
              lang,
            )}
            {staff.length === 0 && bi(
              ' Nobody can be chosen until somebody is added on “Who can sign in”.',
              ' “ব্যবহারকারী ও অ্যাক্সেস” পাতায় কাউকে যোগ না করা পর্যন্ত কাউকে নির্বাচন করা যাবে না।',
              lang,
            )}
          </p>
        </div>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={form.active}
                 onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          {bi('In use', 'চালু রয়েছে', lang)}
        </label>

        <button onClick={save} disabled={busy}>{busy ? tr('Saving…', lang) : bi('Save section', 'শাখা সংরক্ষণ করুন', lang)}</button>
        {editing && (
          <button className="link" style={{ marginLeft: 14 }}
                  onClick={() => { setEditing(null); setForm({ ...blank }); }}>
            {tr('Cancel', lang)}
          </button>
        )}
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
