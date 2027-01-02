import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { type SchoolSettings, getSettings } from '../data/admin';
import { type SchoolClass, listClasses, todayInDhaka } from '../data/attendance';
import { feeClassesFor, studentMatchesSession } from '../data/classteacher';
import {
  type BuilderRowState,
  type CustomFeeItem,
  annualSummaryFor,
  buildCustomLine,
  calcRowTotals,
  expandGroupToLines,
  groupCollectables,
  initialBuilderRows,
  qtyPresetsFor,
  selectedPeriodSummary,
} from '../data/collectbuilder';
import {
  type Collectable,
  type FeeHead,
  type Frequency,
  type PaymentLine,
  collectPayment,
  collectablesFor,
  currentYear,
  listFeeHeads,
  outstanding,
} from '../data/fees';
import { type StudentDetail, findStudents } from '../data/people';
import { effectivePrivilege, explainPrivilege } from '../data/privileges';
import { normalizeSessionYear, sessionPickYears } from '../data/session';
import { matchesStudent, searchNeedle } from '../data/studentsearch';
import { isFeeEligibleStudent, normalStudentStatus } from '../data/studentstatus';
import {
  bi,
  fmtMoney,
  fmtNum,
  studentDisplayName,
  tr,
  trClassName,
  trFeeHead,
  trPeriodLabel,
  useLang,
} from '../i18n';

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function Collect() {
  const lang = useLang();
  const { access } = useAuth();
  const isClassTeacherOnly = access.kind === 'staff' && access.role === 'CLASS_TEACHER';
  const navigate = useNavigate();

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [heads, setHeads] = useState<FeeHead[]>([]);

  // Session & cascading filters
  const [year, setYear] = useState(currentYear());
  const [sessionLabel, setSessionLabel] = useState<string | undefined>(undefined);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);
  const [className, setClassName] = useState('');
  const [classId, setClassId] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [rollFilter, setRollFilter] = useState('');
  const [search, setSearch] = useState('');
  const [student, setStudent] = useState<StudentDetail | null>(null);

  // Builder rows
  const [collectables, setCollectables] = useState<Collectable[]>([]);
  const [rows, setRows] = useState<Record<string, BuilderRowState>>({});
  const [customItems, setCustomItems] = useState<CustomFeeItem[]>([]);
  const [hidePaid, setHidePaid] = useState(true);
  const [includePrevDues, setIncludePrevDues] = useState(true);

  // Payment details
  const [immediatePayment, setImmediatePayment] = useState(true);
  const [method, setMethod] = useState('Cash');
  const [date, setDate] = useState(todayInDhaka());
  const [remarks, setRemarks] = useState('');

  const [loadingRoster, setLoadingRoster] = useState(true);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState('');

  const trClassLabel = (lbl: string) => {
    const idx = lbl.indexOf(' - ');
    return idx > -1 ? `${trClassName(lbl.slice(0, idx), lang)} - ${lbl.slice(idx + 3)}` : trClassName(lbl, lang);
  };
  const trFreq = (freq: Frequency) => {
    if (freq === 'MONTHLY') return bi('Monthly', 'মাসিক', lang);
    if (freq === 'EXAM') return bi('Per Exam', 'পরীক্ষাভিত্তিক', lang);
    if (freq === 'PER_ABSENCE') return bi('Per Absence', 'অনুপস্থিতিভিত্তিক', lang);
    return bi('Annual', 'বার্ষিক', lang);
  };
  const trQtyUnit = (freq: Frequency) => {
    if (freq === 'MONTHLY') return bi('Months', 'মাস', lang);
    if (freq === 'EXAM') return bi('Terms', 'টার্ম', lang);
    if (freq === 'PER_ABSENCE') return bi('Days', 'দিন', lang);
    return bi('Times / Year', 'বার / বছর', lang);
  };
  const trPresetLabel = (label: string) => {
    if (lang === 'en') return label;
    let m: RegExpMatchArray | null;
    if ((m = label.match(/^(\d+(?:\.\d+)?)\s+mos?$/))) return `${fmtNum(m[1], lang)} মাস`;
    if ((m = label.match(/^Remaining\s+\((\d+(?:\.\d+)?)\s+mos?\)$/))) return `বাকি (${fmtNum(m[1], lang)} মাস)`;
    if ((m = label.match(/^(\d+)\s+Terms?$/))) return `${fmtNum(m[1], lang)} টার্ম`;
    if ((m = label.match(/^Remaining\s+\((\d+(?:\.\d+)?)\)$/))) return `বাকি (${fmtNum(m[1], lang)})`;
    if (label === '1 day') return '১ দিন';
    if ((m = label.match(/^All\s+\((\d+(?:\.\d+)?)\s+days?\)$/))) return `সব (${fmtNum(m[1], lang)} দিন)`;
    if ((m = label.match(/^Remaining\s+\((\d+(?:\.\d+)?)x\)$/))) return `বাকি (${fmtNum(m[1], lang)}x)`;
    if (label === '0.5x (Half)') return '০.৫x (অর্ধেক)';
    if (label === '1x (Full)') return '১x (পূর্ণ)';
    return fmtNum(label, lang);
  };
  const trPeriodSummary = (raw: string) => {
    if (lang === 'en') return raw;
    let m: RegExpMatchArray | null;
    if ((m = raw.match(/^(\d+)\s+unpaid period\(s\) available$/))) {
      return `${fmtNum(m[1], lang)}টি অপরিশোধিত পর্ব বাকি`;
    }
    if ((m = raw.match(/^(.*?)\s+\.\.\s+(.*?)\s+\((\d+)\)$/))) {
      return `${trPeriodLabel(m[1], lang)} .. ${trPeriodLabel(m[2], lang)} (${fmtNum(m[3], lang)})`;
    }
    if (raw.includes(', ')) {
      return raw.split(', ').map((p) => trPeriodLabel(p, lang)).join(', ');
    }
    return trPeriodLabel(raw, lang);
  };
  const trExplainPriv = (priv: string) => {
    if (lang === 'en') return explainPrivilege(priv);
    if (priv === 'Scholarship' || priv === 'Donor family') return 'বেতন সম্পূর্ণ মওকুফ';
    if (priv === 'Half fee') return 'বেতন ৫০% মওকুফ';
    return 'কোনো ছাড় নেই — পূর্ণ হার';
  };
  const trPriv = (priv: string) => (priv === 'General' ? bi('General', 'সাধারণ', lang) : tr(priv, lang));

  const years = useMemo(
    () => sessionPickYears(currentYear(), sessionLabel),
    [sessionLabel],
  );

  useEffect(() => {
    Promise.all([
      listClasses(),
      findStudents(null, ''),
      listFeeHeads(),
      getSettings().catch(() => null),
    ])
      .then(([c, allStudents, fh, settings]) => {
        const scopedClasses = feeClassesFor(access, c);
        const allowedIds = new Set(scopedClasses.map((x) => x.classId));
        const activeYear = normalizeSessionYear(settings?.sessionLabel, '');
        setClasses(scopedClasses);
        setStudents(
          isClassTeacherOnly
            ? allStudents.filter(
              (s) => allowedIds.has(s.classId) && studentMatchesSession(s.session, activeYear),
            )
            : allStudents,
        );
        if (isClassTeacherOnly && scopedClasses.length > 0) {
          setClassName(scopedClasses[0].className);
          if (scopedClasses.length === 1) setClassId(scopedClasses[0].classId);
        } else if (isClassTeacherOnly && scopedClasses.length === 0) {
          setProblem(bi(
            'No class is assigned to you yet. Ask an administrator to assign your class.',
            'আপনার নামে এখনো কোনো শ্রেণি নির্ধারিত হয়নি। অ্যাডমিনের সাথে যোগাযোগ করুন।',
            lang,
          ));
        }
        setHeads(fh.filter((h) => h.active !== false));
        setSchoolSettings(settings);
        setSessionLabel(settings?.sessionLabel);
        if (activeYear) setYear(activeYear);
      })
      .catch(() => setProblem(bi(
        'Could not load classes and students.',
        'শ্রেণি ও শিক্ষার্থীর তথ্য লোড করা যায়নি।',
        lang,
      )))
      .finally(() => setLoadingRoster(false));
  }, [access, isClassTeacherOnly]);

  const classNames = useMemo(
    () => [...new Set(classes.map((c) => c.className))],
    [classes],
  );

  const sectionOptions = useMemo(
    () => (className ? classes.filter((c) => c.className === className) : classes),
    [classes, className],
  );

  const scopeByClassSection = useMemo(
    () => students.filter((s) =>
      (!className || s.className === className) &&
      (!classId || s.classId === classId),
    ),
    [students, className, classId],
  );

  const groupOptions = useMemo(
    () => [...new Set(scopeByClassSection.map((s) => (s.groupName ?? '').trim()).filter(Boolean))].sort(),
    [scopeByClassSection],
  );

  const rollOptions = useMemo(() => {
    const byRoll = new Map<number, StudentDetail[]>();
    for (const s of scopeByClassSection) {
      if (groupFilter && (s.groupName ?? '').trim() !== groupFilter) continue;
      const list = byRoll.get(s.rollNo);
      if (list) list.push(s);
      else byRoll.set(s.rollNo, [s]);
    }
    return [...byRoll.entries()].sort((a, b) => a[0] - b[0]);
  }, [scopeByClassSection, groupFilter]);

  const matchingStudents = useMemo(() => {
    const needle = searchNeedle(search);
    return scopeByClassSection.filter((s) => {
      if (groupFilter && (s.groupName ?? '').trim() !== groupFilter) return false;
      if (rollFilter && String(s.rollNo) !== rollFilter) return false;
      return matchesStudent(s, needle);
    });
  }, [scopeByClassSection, groupFilter, rollFilter, search]);

  // Keep section/group/roll filters consistent when class changes
  function pickClass(nextClassName: string) {
    setClassName(nextClassName);
    setClassId('');
    setGroupFilter('');
    setRollFilter('');
    if (student && nextClassName && student.className !== nextClassName) {
      setStudent(null);
    }
  }

  function pickSection(nextClassId: string) {
    setClassId(nextClassId);
    setGroupFilter('');
    setRollFilter('');
    if (student && nextClassId && student.classId !== nextClassId) {
      setStudent(null);
    }
  }

  function pickRoll(nextRoll: string) {
    setRollFilter(nextRoll);
    if (!nextRoll) return;
    const matches = scopeByClassSection.filter(
      (s) => (!groupFilter || (s.groupName ?? '').trim() === groupFilter) && String(s.rollNo) === nextRoll,
    );
    if (matches.length === 1) {
      setStudent(matches[0]);
      setProblem('');
    }
  }

  function chooseStudent(id: string) {
    const picked = students.find((s) => s.studentId === id) ?? null;
    setStudent(picked);
    setProblem('');
    if (picked && !isFeeEligibleStudent(picked)) {
      setHidePaid(false);
    }
    if (picked) {
      setClassName(picked.className);
      setClassId(picked.classId);
      setGroupFilter((picked.groupName ?? '').trim());
      setRollFilter(String(picked.rollNo));
    }
  }

  function resetFilters() {
    if (isClassTeacherOnly && classes.length > 0) {
      const firstGrade = classes[0].className;
      const secs = classes.filter((c) => c.className === firstGrade);
      setClassName(firstGrade);
      setClassId(secs.length === 1 ? secs[0].classId : '');
    } else {
      setClassName('');
      setClassId('');
    }
    setGroupFilter('');
    setRollFilter('');
    setSearch('');
    setStudent(null);
    setCollectables([]);
    setRows({});
    setCustomItems([]);
    setProblem('');
  }

  // Load collectables whenever student or session changes
  useEffect(() => {
    if (!student) {
      setCollectables([]);
      setRows({});
      return;
    }
    let live = true;
    setBusy(true);
    setProblem('');
    const prevYear = String(Number(year) - 1);
    Promise.all([
      collectablesFor(student, year),
      includePrevDues
        ? collectablesFor(student, prevYear).then((cs) => cs.filter((c) => outstanding(c) > 0))
        : Promise.resolve([] as Collectable[]),
    ])
      .then(([current, prevDues]) => {
        const cs = [...prevDues, ...current];
        if (!live) return;
        setCollectables(cs);
        setRows(initialBuilderRows(groupCollectables(cs)));
      })
      .catch(() => {
        if (live) {
          setProblem(bi(
            'Could not load fee items for this student.',
            'এই শিক্ষার্থীর ফি তালিকা লোড করা যায়নি।',
            lang,
          ));
        }
      })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [student, year, includePrevDues]);

  const groups = useMemo(() => groupCollectables(collectables), [collectables]);
  const summary = useMemo(() => annualSummaryFor(groups), [groups]);

  const paidGroupsCount = groups.filter((g) => g.isFullyPaid).length;
  const visibleGroups = hidePaid ? groups.filter((g) => !g.isFullyPaid) : groups;
  const selectableGroups = visibleGroups.filter((g) => !g.isFullyPaid);

  const allVisibleChecked =
    (selectableGroups.length > 0 || customItems.length > 0) &&
    selectableGroups.every((g) => rows[g.key]?.checked) &&
    customItems.every((c) => c.checked);

  function toggleAllVisible(on: boolean) {
    setRows((prev) => {
      const next = { ...prev };
      for (const g of selectableGroups) {
        const cur = next[g.key] ?? {
          checked: false,
          unitRate: g.baseRate.toFixed(2),
          qty: String(g.defaultQty),
          discount: '0',
        };
        const curQty = Number(cur.qty) || 0;
        next[g.key] = {
          ...cur,
          checked: on,
          qty: on && curQty <= 0 ? String(g.defaultQty || 1) : cur.qty,
        };
      }
      return next;
    });
    setCustomItems((prev) => prev.map((c) => ({ ...c, checked: on })));
  }

  function fillRemainingFees() {
    setRows((prev) => {
      const next = { ...prev };
      for (const g of groups) {
        if (g.isFullyPaid) continue;
        next[g.key] = {
          checked: true,
          unitRate: g.baseRate.toFixed(2),
          qty: String(g.remainingQty),
          discount: '0',
        };
      }
      return next;
    });
    setProblem('');
  }

  function updateRow(feeHeadId: string, patch: Partial<BuilderRowState>) {
    setRows((prev) => ({
      ...prev,
      [feeHeadId]: {
        checked: prev[feeHeadId]?.checked ?? true,
        unitRate: prev[feeHeadId]?.unitRate ?? '0',
        qty: prev[feeHeadId]?.qty ?? '1',
        discount: prev[feeHeadId]?.discount ?? '0',
        ...patch,
      },
    }));
  }

  function addCustomItem() {
    const defaultHead = heads[0];
    setCustomItems((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        feeHeadId: defaultHead?.feeHeadId ?? '',
        periodLabel: `EXTRA-${year}`,
        unitRate: '100',
        qty: '1',
        discount: '0',
        checked: true,
      },
    ]);
  }

  function updateCustom(id: string, patch: Partial<CustomFeeItem>) {
    setCustomItems((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function removeCustom(id: string) {
    setCustomItems((prev) => prev.filter((c) => c.id !== id));
  }

  // Build PaymentLines + live totals
  const lines: PaymentLine[] = useMemo(() => {
    const out: PaymentLine[] = [];
    for (const g of groups) {
      out.push(...expandGroupToLines(g, rows[g.key], year));
    }
    for (const item of customItems) {
      const head = heads.find((h) => h.feeHeadId === item.feeHeadId);
      const line = buildCustomLine(item, head, year);
      if (line) out.push(line);
    }
    return out;
  }, [groups, rows, customItems, heads, year]);

  const collectingTotal = round2(lines.reduce((t, l) => t + l.amountPaid, 0));
  const collectingDiscount = round2(lines.reduce((t, l) => t + l.discountAmount, 0));
  const balanceAfter = Math.max(0, round2(summary.remainingDue - collectingTotal - collectingDiscount));

  const privilege = student
    ? effectivePrivilege(student.privilege, student.gender, year, schoolSettings)
    : 'General';
  const privBadgeClass =
    privilege === 'Scholarship'
      ? 'accent'
      : privilege === 'Donor family'
        ? 'warn'
        : privilege === 'Half fee'
          ? 'info'
          : '';

  async function submit() {
    if (!student) {
      setProblem(bi('Select a student first.', 'প্রথমে একজন শিক্ষার্থী নির্বাচন করুন।', lang));
      return;
    }
    if (!lines.length) {
      setProblem(bi(
        'Select at least one fee item with an amount greater than 0.',
        'শূন্যের চেয়ে বেশি পরিমাণের অন্তত একটি ফি খাত নির্বাচন করুন।',
        lang,
      ));
      return;
    }
    if (collectingTotal <= 0 && collectingDiscount <= 0) {
      setProblem(bi(
        'The total is zero — nothing would be collected.',
        'মোট পরিমাণ শূন্য — কিছুই আদায় করা হবে না।',
        lang,
      ));
      return;
    }
    setSubmitting(true);
    setProblem('');
    try {
      const receiptNo = await collectPayment({
        student,
        lines,
        method,
        paymentDate: date,
        remarks,
        createdBy: access.kind === 'staff' ? access.email : '',
        status: immediatePayment ? 'PAID' : 'UNPAID',
      });
      navigate(`/fees/receipts/${receiptNo}`);
    } catch {
      setProblem(bi(
        'That payment was refused. Only the head or the accounts user may collect fees.',
        'ফি আদায় প্রত্যাখ্যাত হয়েছে। কেবল প্রধান শিক্ষক বা হিসাবরক্ষক ফি আদায় করতে পারেন।',
        lang,
      ));
      setSubmitting(false);
    }
  }

  return (
    <div className="wrap">
      <div className="collect-head">
        <div>
          <Link to="/fees/receipts" className="collect-back">
            {bi('← Back to Receipts', '← রসিদ তালিকায় ফিরুন', lang)}
          </Link>
          <h1>{bi('Collect Student Fee & Issue Receipt', 'শিক্ষার্থীর ফি আদায় ও রসিদ ইস্যু', lang)}</h1>
          <p className="collect-head-sub">
            {bi(
              'Bill multiple fee items (Tuition, Session, Exams, Lab) and collect full or partial payments cleanly',
              'একাধিক ফি খাত (মাসিক বেতন, সেশন, পরীক্ষা, ল্যাব) একত্রে বিল করুন এবং পূর্ণ বা আংশিক ফি আদায় করুন',
              lang,
            )}
          </p>
        </div>
        <Link
          to={student ? `/students/${student.studentId}/fees` : '/fees/dues'}
          className="collect-btn-outline"
        >
          {student
            ? bi('View Student Fee Statement', 'শিক্ষার্থীর ফি বিবরণী দেখুন', lang)
            : bi('View Class Dues', 'শ্রেণির বকেয়া দেখুন', lang)}
        </Link>
      </div>

      <div className="card">
        {/* 1. Select Session & Student */}
        <div className="collect-box">
          <div className="collect-box-bar">
            <span className="collect-box-title">{bi('Select Session & Student', 'শিক্ষাবর্ষ ও শিক্ষার্থী নির্বাচন', lang)}</span>
            <button type="button" className="collect-btn-sm" onClick={resetFilters}>
              {bi('Reset Filters', 'ফিল্টার রিসেট', lang)}
            </button>
          </div>

          <div className="collect-grid-5">
            <div className="collect-field">
              <label htmlFor="cy">{tr('Session', lang)}</label>
              <select id="cy" value={year} onChange={(e) => setYear(e.target.value)}>
                {years.map((y) => <option key={y} value={y}>{fmtNum(y, lang)}</option>)}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="ccl">{bi('Class / Grade', 'শ্রেণি', lang)}</label>
              <select id="ccl" value={className} onChange={(e) => pickClass(e.target.value)}>
                {(!isClassTeacherOnly || classNames.length > 1) && (
                  <option value="">{isClassTeacherOnly ? tr('All my classes', lang) : tr('All classes', lang)}</option>
                )}
                {classNames.map((n) => <option key={n} value={n}>{trClassName(n, lang)}</option>)}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="cse">{tr('Section', lang)}</label>
              <select id="cse" value={classId} onChange={(e) => pickSection(e.target.value)}>
                {(!isClassTeacherOnly || sectionOptions.length > 1) && (
                  <option value="">
                    {isClassTeacherOnly
                      ? bi('All My Sections', 'আমার সকল শাখা', lang)
                      : bi('All Sections', 'সকল শাখা', lang)}
                  </option>
                )}
                {sectionOptions.map((c) => (
                  <option key={c.classId} value={c.classId}>
                    {className ? (c.section || trClassLabel(c.displayName)) : trClassLabel(c.displayName)}
                  </option>
                ))}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="cgr">{tr('Group', lang)}</label>
              <select
                id="cgr"
                value={groupFilter}
                disabled={groupOptions.length === 0}
                onChange={(e) => { setGroupFilter(e.target.value); setRollFilter(''); }}
              >
                <option value="">
                  {groupOptions.length
                    ? tr('All groups', lang)
                    : bi('All Groups (N/A)', 'সকল বিভাগ (প্রযোজ্য নয়)', lang)}
                </option>
                {groupOptions.map((g) => <option key={g} value={g}>{tr(g, lang)}</option>)}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="crl">{tr('Roll No', lang)}</label>
              <select id="crl" value={rollFilter} onChange={(e) => pickRoll(e.target.value)}>
                <option value="">{bi('All Rolls', 'সকল রোল', lang)}</option>
                {rollOptions.map(([roll, list]) => (
                  <option key={roll} value={String(roll)}>
                    {list.length === 1
                      ? bi(
                        `Roll #${roll} — ${list[0].fullName}`,
                        `রোল #${fmtNum(roll, lang)} — ${studentDisplayName(list[0], lang)}`,
                        lang,
                      )
                      : bi(
                        `Roll #${roll} (${list.length} students)`,
                        `রোল #${fmtNum(roll, lang)} (${fmtNum(list.length, lang)} জন)`,
                        lang,
                      )}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="collect-grid-2">
            <div className="collect-field">
              <label htmlFor="cst">
                <span>{tr('Student', lang)}</span>
                <span className="collect-badge info">
                  {tr(`${matchingStudents.length} student(s)`, lang)}
                </span>
              </label>
              <select
                id="cst"
                value={student?.studentId ?? ''}
                onChange={(e) => chooseStudent(e.target.value)}
                disabled={loadingRoster}
              >
                <option value="">
                  {loadingRoster
                    ? bi('Loading students…', 'শিক্ষার্থী তালিকা লোড হচ্ছে…', lang)
                    : matchingStudents.length
                      ? bi('--------- Select Student ---------', '--------- শিক্ষার্থী নির্বাচন করুন ---------', lang)
                      : bi('No matching students found', 'মিলছে এমন কোনো শিক্ষার্থী পাওয়া যায়নি', lang)}
                </option>
                {matchingStudents.map((s) => (
                  <option key={s.studentId} value={s.studentId}>
                    {bi(
                      `Roll #${s.rollNo} — ${s.fullName} (${s.className} - ${s.section}${s.groupName ? `, ${s.groupName}` : ''})${s.regNo ? ` [Reg: ${s.regNo}]` : ''}`,
                      `রোল #${fmtNum(s.rollNo, lang)} — ${studentDisplayName(s, lang)} (${trClassName(s.className, lang)} - ${s.section}${s.groupName ? `, ${tr(s.groupName, lang)}` : ''})${s.regNo ? ` [রেজি: ${fmtNum(s.regNo, lang)}]` : ''}`,
                      lang,
                    )}
                  </option>
                ))}
              </select>
            </div>

            <div className="collect-field">
              <label htmlFor="cq">{bi('Quick Search', 'দ্রুত খুঁজুন', lang)}</label>
              <input
                id="cq"
                autoComplete="off"
                placeholder={bi('Name, Reg# or Roll...', 'নাম, রেজি. নং বা রোল লিখুন...', lang)}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {year !== currentYear() && (
            <p style={{ color: 'var(--muted)', fontSize: 12.5, margin: '10px 0 0' }}>
              {bi(
                `${year} is a past session. Rates are read from the student's current class card — verify before collecting arrears.`,
                `${fmtNum(year, lang)} একটি পূর্ববর্তী শিক্ষাবর্ষ। শিক্ষার্থীর বর্তমান শ্রেণির হার দেখানো হচ্ছে — বকেয়া আদায়ের আগে যাচাই করে নিন।`,
                lang,
              )}
            </p>
          )}

          {student && (
            <>
              <div className="collect-strip">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--muted)' }}>{tr('Category', lang)}:</span>
                  <span className={`collect-badge ${privBadgeClass}`}>{trPriv(privilege)}</span>
                  {!isFeeEligibleStudent(student) && (
                    <span className="collect-badge bad">
                      {tr(normalStudentStatus(student), lang)} — {bi('excluded from fees', 'ফি হিসাবের বাইরে', lang)}
                    </span>
                  )}
                  <span className="collect-badge">
                    {trClassName(student.className, lang)} - {student.section} • {tr('Roll', lang)} #{fmtNum(student.rollNo, lang)}
                    {student.groupName ? ` • ${tr(student.groupName, lang)}` : ''}
                    {student.admissionDate ? ` • ${bi('Admitted', 'ভর্তি', lang)} ${fmtNum(student.admissionDate, lang)}` : ''}
                  </span>
                </div>
                <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>
                  {trExplainPriv(privilege)}
                </span>
              </div>

              <div className="collect-strip">
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--ink)' }}>
                    {bi(`Annual Fee Status (${year})`, `বার্ষিক ফি অবস্থা (${fmtNum(year, lang)})`, lang)}
                  </div>
                  <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                    {bi('Net Expected:', 'মোট প্রদেয়:', lang)}{' '}
                    <strong style={{ color: 'var(--ink)' }}>৳{fmtMoney(summary.netAnnualTotal, lang)}</strong>
                    {' • '}
                    {bi('Paid to Date:', 'এ পর্যন্ত পরিশোধিত:', lang)}{' '}
                    <strong style={{ color: 'var(--accent)' }}>৳{fmtMoney(summary.totalPaid, lang)}</strong>
                    {summary.totalDiscount > 0 && (
                      <>
                        {' • '}
                        {tr('Discount', lang)}: <strong>৳{fmtMoney(summary.totalDiscount, lang)}</strong>
                      </>
                    )}
                    {' • '}
                    {bi('Remaining Due:', 'বকেয়া:', lang)}{' '}
                    <strong style={{ color: summary.remainingDue > 0 ? 'var(--bad)' : 'var(--accent)' }}>
                      ৳{fmtMoney(summary.remainingDue, lang)}
                    </strong>
                  </div>
                </div>
                {summary.remainingDue > 0 && (
                  <button
                    type="button"
                    className="collect-btn-sm primary"
                    onClick={fillRemainingFees}
                  >
                    {bi('Fill Remaining Year Fees', 'সারা বছরের বাকি ফি পূরণ করুন', lang)}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* 2. Multi-Item Fee Builder */}
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          gap: 10, flexWrap: 'wrap', marginBottom: 10,
        }}>
          <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
            {bi('Fee Items & Breakdown', 'ফি খাত ও বিস্তারিত হিসাব', lang)}
          </span>
        </div>

        <div className="collect-builder">
          <div className="collect-builder-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)' }}>
                {bi(
                  'Select the fee items to collect (Monthly tuition, Session, Exams, Lab):',
                  'আদায়যোগ্য ফি খাতসমূহ নির্বাচন করুন (মাসিক বেতন, সেশন, পরীক্ষা, ল্যাব):',
                  lang,
                )}
              </span>
              <label className="collect-switch">
                <input
                  type="checkbox"
                  checked={includePrevDues}
                  onChange={(e) => setIncludePrevDues(e.target.checked)}
                />
                <span>{bi(
                  `Include ${Number(year) - 1} dues`,
                  `${fmtNum(Number(year) - 1, lang)} সালের বকেয়া অন্তর্ভুক্ত করুন`,
                  lang,
                )}</span>
              </label>
              {paidGroupsCount > 0 && (
                <label className="collect-switch">
                  <input
                    type="checkbox"
                    checked={hidePaid}
                    onChange={(e) => setHidePaid(e.target.checked)}
                  />
                  <span>{bi('Hide fees already paid', 'পরিশোধিত ফি লুকান', lang)}</span>
                  {hidePaid && (
                    <span className="collect-badge">
                      {bi(`${paidGroupsCount} paid hidden`, `${fmtNum(paidGroupsCount, lang)}টি পরিশোধিত লুকানো`, lang)}
                    </span>
                  )}
                </label>
              )}
            </div>

            {student && (
              <button type="button" className="collect-btn-sm" onClick={addCustomItem}>
                {bi('+ Add Custom Fee Item', '+ অতিরিক্ত ফি খাত যোগ করুন', lang)}
              </button>
            )}
          </div>

          <div className="collect-table-wrap">
            <table className="collect-table">
              <thead>
                <tr>
                  <th style={{ width: 42, textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={allVisibleChecked}
                      disabled={!student || (selectableGroups.length === 0 && customItems.length === 0)}
                      title={bi('Select/Deselect All', 'সব নির্বাচন / বাতিল করুন', lang)}
                      onChange={(e) => toggleAllVisible(e.target.checked)}
                    />
                  </th>
                  <th>{bi('Fee Item / Category', 'ফি খাত / বিবরণ', lang)}</th>
                  <th style={{ width: 120, textAlign: 'right' }}>{bi('Base Rate (৳)', 'নির্ধারিত হার (৳)', lang)}</th>
                  <th style={{ width: 195, textAlign: 'center' }}>{bi('Qty / Months / Terms', 'পরিমাণ / মাস / টার্ম', lang)}</th>
                  <th style={{ width: 125, textAlign: 'right' }}>{bi('Discount (৳)', 'ছাড় (৳)', lang)}</th>
                  <th style={{ width: 125, textAlign: 'right' }}>{bi('Subtotal (৳)', 'উপমোট (৳)', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {!student && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '26px 12px', color: 'var(--muted)' }}>
                      {bi(
                        'Please select a student above to load class fee items.',
                        'শ্রেণির ফি খাত দেখতে অনুগ্রহ করে উপরে একজন শিক্ষার্থী নির্বাচন করুন।',
                        lang,
                      )}
                    </td>
                  </tr>
                )}
                {student && busy && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '22px 12px', color: 'var(--muted)' }}>
                      {bi(
                        `Loading fee items for ${student.fullName}…`,
                        `${studentDisplayName(student, lang)}-এর ফি তালিকা লোড হচ্ছে…`,
                        lang,
                      )}
                    </td>
                  </tr>
                )}
                {student && !busy && visibleGroups.length === 0 && customItems.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '22px 12px', color: 'var(--muted)' }}>
                      {groups.length === 0
                        ? bi(
                          `No fee rates are set for ${student.className} in ${year}. Set them under Fee setup or add a custom item.`,
                          `${fmtNum(year, lang)} শিক্ষাবর্ষে ${trClassName(student.className, lang)}-এর কোনো ফি হার নির্ধারিত নেই। ফি সেটআপ থেকে নির্ধারণ করুন অথবা অতিরিক্ত খাত যোগ করুন।`,
                          lang,
                        )
                        : bi(
                          'Every fee item for this session is already paid. Uncheck "Hide fees already paid" to review them.',
                          'এই শিক্ষাবর্ষের সকল ফি ইতিমধ্যে পরিশোধিত। দেখতে "পরিশোধিত ফি লুকান" টিক চিহ্নটি সরান।',
                          lang,
                        )}
                    </td>
                  </tr>
                )}

                {student && !busy && visibleGroups.map((g) => {
                  const row = rows[g.key] ?? {
                    checked: false,
                    unitRate: g.baseRate.toFixed(2),
                    qty: String(g.defaultQty),
                    discount: '0',
                  };
                  const totals = g.isFullyPaid
                    ? { gross: 0, discount: 0, subtotal: 0 }
                    : calcRowTotals(row);
                  const presets = qtyPresetsFor(g);
                  const freq = trFreq(g.head.frequency);
                  const freqClass =
                    g.head.frequency === 'MONTHLY'
                      ? 'info'
                      : g.head.frequency === 'EXAM'
                        ? 'accent'
                        : g.head.frequency === 'PER_ABSENCE'
                          ? 'bad'
                          : '';
                  const qtyNum = Number(row.qty) || 0;

                  return (
                    <tr key={g.key} className={g.isFullyPaid ? 'is-paid' : undefined}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={!g.isFullyPaid && row.checked}
                          disabled={g.isFullyPaid}
                          title={g.isFullyPaid
                            ? bi('Already fully paid for this session', 'এই শিক্ষাবর্ষের জন্য সম্পূর্ণ পরিশোধিত', lang)
                            : bi(`Include ${g.head.headName}`, `${trFeeHead(g.head.headName, lang)} অন্তর্ভুক্ত করুন`, lang)}
                          onChange={(e) => updateRow(g.key, {
                            checked: e.target.checked,
                            qty: e.target.checked && qtyNum <= 0 ? String(g.defaultQty || 1) : row.qty,
                          })}
                        />
                      </td>
                      <td>
                        <div className="collect-item-meta">
                          <span className="collect-item-title">{trFeeHead(g.head.headName, lang)}</span>
                          {g.sessionYear && g.sessionYear !== year && (
                            <span className="collect-badge">
                              {bi(`${g.sessionYear} due`, `${fmtNum(g.sessionYear, lang)} সালের বকেয়া`, lang)}
                            </span>
                          )}
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {g.isFullyPaid ? (
                              <span className="collect-badge accent">
                                {bi(
                                  `Already Paid (${g.paidPeriodsCount}/${g.periods.length})`,
                                  `পরিশোধিত (${fmtNum(g.paidPeriodsCount, lang)}/${fmtNum(g.periods.length, lang)})`,
                                  lang,
                                )}
                              </span>
                            ) : (g.paidAmount > 0 || g.paidDiscount > 0) ? (
                              <span className="collect-badge info">
                                {bi(
                                  `৳${fmtMoney(g.paidAmount + g.paidDiscount, lang)} Paid • ৳${fmtMoney(g.remainingAmount, lang)} Left`,
                                  `৳${fmtMoney(g.paidAmount + g.paidDiscount, lang)} পরিশোধিত • ৳${fmtMoney(g.remainingAmount, lang)} বাকি`,
                                  lang,
                                )}
                              </span>
                            ) : null}
                            <span className={`collect-badge ${freqClass}`}>{freq}</span>
                          </div>
                        </div>
                        <div className="collect-item-sub">
                          {trPeriodSummary(selectedPeriodSummary(g, row.checked ? qtyNum : 0))}
                          {g.waivedPerUnit > 0 && (
                            <span>
                              {' · '}
                              {bi(
                                `৳${fmtMoney(g.waivedPerUnit, lang)}/unit privilege waiver applied`,
                                `প্রতি এককে ৳${fmtMoney(g.waivedPerUnit, lang)} সুবিধা ছাড় প্রয়োগ হয়েছে`,
                                lang,
                              )}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label={bi(`rate ${g.head.headName}`, `${trFeeHead(g.head.headName, lang)}-এর হার`, lang)}
                          style={{ textAlign: 'right' }}
                          disabled={g.isFullyPaid}
                          value={row.unitRate}
                          onChange={(e) => updateRow(g.key, { unitRate: e.target.value })}
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={g.remainingQty}
                            aria-label={bi(`qty ${g.head.headName}`, `${trFeeHead(g.head.headName, lang)}-এর পরিমাণ`, lang)}
                            style={{ width: 68, textAlign: 'center' }}
                            disabled={g.isFullyPaid}
                            value={row.qty}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const n = Number(raw);
                              const clamped = raw !== '' && Number.isFinite(n) && n > g.remainingQty
                                ? String(g.remainingQty)
                                : raw;
                              updateRow(g.key, {
                                qty: clamped,
                                checked: Number(clamped) > 0,
                              });
                            }}
                          />
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {trQtyUnit(g.head.frequency)}
                          </span>
                        </div>
                        {presets.length > 0 && (
                          <div className="collect-presets">
                            {presets.map((pr) => (
                              <button
                                key={pr.label}
                                type="button"
                                className={`collect-preset ${pr.primary ? 'primary' : ''}`}
                                onClick={() => updateRow(g.key, {
                                  checked: true,
                                  qty: String(pr.qty),
                                })}
                              >
                                {trPresetLabel(pr.label)}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label={bi(`discount ${g.head.headName}`, `${trFeeHead(g.head.headName, lang)}-এর ছাড়`, lang)}
                          style={{ textAlign: 'right' }}
                          disabled={g.isFullyPaid || !row.checked}
                          value={row.discount}
                          onChange={(e) => updateRow(g.key, { discount: e.target.value })}
                        />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--ink)' }}>
                        ৳{fmtMoney(row.checked ? totals.subtotal : 0, lang)}
                      </td>
                    </tr>
                  );
                })}

                {student && customItems.map((item) => {
                  const totals = calcRowTotals(item);
                  return (
                    <tr key={item.id}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={(e) => updateCustom(item.id, { checked: e.target.checked })}
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <select
                            aria-label={bi('Custom fee head', 'অতিরিক্ত ফি খাত', lang)}
                            style={{ flex: '1 1 130px' }}
                            value={item.feeHeadId}
                            onChange={(e) => updateCustom(item.id, { feeHeadId: e.target.value })}
                          >
                            {heads.map((h) => (
                              <option key={h.feeHeadId} value={h.feeHeadId}>{trFeeHead(h.headName, lang)}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            aria-label={bi('Custom fee period', 'অতিরিক্ত ফির পর্ব', lang)}
                            placeholder="HALF_YEARLY-2026"
                            style={{ flex: '1 1 130px' }}
                            value={item.periodLabel}
                            onChange={(e) => updateCustom(item.id, { periodLabel: e.target.value })}
                          />
                          <button
                            type="button"
                            className="collect-btn-sm danger"
                            title={bi('Remove custom item', 'অতিরিক্ত খাতটি সরান', lang)}
                            onClick={() => removeCustom(item.id)}
                          >
                            {tr('Remove', lang)}
                          </button>
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label={bi('custom rate', 'অতিরিক্ত খাতের হার', lang)}
                          style={{ textAlign: 'right' }}
                          value={item.unitRate}
                          onChange={(e) => updateCustom(item.id, { unitRate: e.target.value })}
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            aria-label={bi('custom qty', 'অতিরিক্ত খাতের পরিমাণ', lang)}
                            style={{ width: 68, textAlign: 'center' }}
                            value={item.qty}
                            onChange={(e) => updateCustom(item.id, { qty: e.target.value })}
                          />
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>{bi('Qty', 'সংখ্যা', lang)}</span>
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label={bi('custom discount', 'অতিরিক্ত খাতের ছাড়', lang)}
                          style={{ textAlign: 'right' }}
                          disabled={!item.checked}
                          value={item.discount}
                          onChange={(e) => updateCustom(item.id, { discount: e.target.value })}
                        />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--ink)' }}>
                        ৳{fmtMoney(item.checked ? totals.subtotal : 0, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5} style={{ textAlign: 'right', color: 'var(--ink-soft)' }}>
                    {bi('Multi-Item Calculated Total:', 'নির্বাচিত খাতসমূহের সর্বমোট:', lang)}
                  </td>
                  <td style={{ textAlign: 'right', color: 'var(--ink)' }}>
                    ৳{fmtMoney(collectingTotal, lang)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* 3. Payment Collection Summary & Receipt Controls */}
        {student && (
          <div className="collect-box" style={{ marginBottom: 0 }}>
            <div className="collect-summary-bar">
              <div>
                <span style={{ color: 'var(--muted)' }}>{bi('Session Remaining:', 'শিক্ষাবর্ষের বকেয়া:', lang)}</span>{' '}
                <strong>৳{fmtMoney(summary.remainingDue, lang)}</strong>
                <span style={{ margin: '0 8px', color: 'var(--muted)' }}>•</span>
                <span style={{ color: 'var(--muted)' }}>
                  {immediatePayment
                    ? bi('Collecting Now:', 'এখন আদায়:', lang)
                    : bi('Challan Billed:', 'চালানে ধার্য:', lang)}
                </span>{' '}
                <strong style={{ color: immediatePayment ? 'var(--accent)' : 'var(--bad)' }}>
                  ৳{fmtMoney(collectingTotal, lang)}
                </strong>
                {collectingDiscount > 0 && (
                  <>
                    <span style={{ margin: '0 8px', color: 'var(--muted)' }}>•</span>
                    <span style={{ color: 'var(--muted)' }}>{tr('Discount', lang)}:</span>{' '}
                    <strong>৳{fmtMoney(collectingDiscount, lang)}</strong>
                  </>
                )}
                <span style={{ margin: '0 8px', color: 'var(--muted)' }}>•</span>
                <span style={{ color: 'var(--muted)' }}>
                  {immediatePayment
                    ? bi('Balance After:', 'আদায়ের পর বকেয়া:', lang)
                    : bi('Balance If Paid:', 'পরিশোধের পর বকেয়া:', lang)}
                </span>{' '}
                <strong style={{ color: balanceAfter > 0 ? 'var(--bad)' : 'var(--accent)' }}>
                  ৳{fmtMoney(balanceAfter, lang)}
                </strong>
              </div>
              <span className={`collect-badge ${
                lines.length === 0
                  ? ''
                  : !immediatePayment
                    ? 'bad'
                    : balanceAfter === 0
                      ? 'accent'
                      : 'warn'
              }`}>
                {lines.length === 0
                  ? bi('NONE SELECTED', 'কোনোটি নির্বাচিত নয়', lang)
                  : !immediatePayment
                    ? tr('UNPAID CHALLAN', lang)
                    : balanceAfter === 0
                      ? bi('SETTLED IN FULL', 'সম্পূর্ণ পরিশোধ', lang)
                      : bi('PARTIAL COLLECTION', 'আংশিক আদায়', lang)}
              </span>
            </div>

            <div className={`collect-pay-mode ${!immediatePayment ? 'is-unpaid' : ''}`}>
              <label className="collect-pay-toggle">
                <input
                  type="checkbox"
                  checked={immediatePayment}
                  onChange={(e) => setImmediatePayment(e.target.checked)}
                />
                <span>{bi('Immediate payment (mark as Paid)', 'তাৎক্ষণিক পরিশোধ (পরিশোধিত হিসেবে চিহ্নিত করুন)', lang)}</span>
              </label>
              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                {immediatePayment
                  ? bi(
                    'Paid now — updates student balance and collection totals immediately.',
                    'এখনই পরিশোধিত — শিক্ষার্থীর বকেয়া ও মোট আদায় তাৎক্ষণিকভাবে হালনাগাদ হবে।',
                    lang,
                  )
                  : bi(
                    'Unpaid mode — issues a 3-Part Challan marked Unpaid until collected later.',
                    'অপরিশোধিত মোড — পরে আদায়ের জন্য অপরিশোধিত হিসেবে ৩-অংশের চালান ইস্যু হবে।',
                    lang,
                  )}
              </span>
            </div>

            <div className="collect-grid-pay">
              <div className="collect-field">
                <label htmlFor="pm">{bi('Payment Method', 'পরিশোধের মাধ্যম', lang)}</label>
                <select id="pm" value={method} onChange={(e) => setMethod(e.target.value)}>
                  {['Cash', 'bKash', 'Nagad', 'Bank', 'Card'].map((x) => (
                    <option key={x} value={x}>{tr(x, lang)}</option>
                  ))}
                </select>
              </div>

              <div className="collect-field">
                <label htmlFor="pd">
                  {immediatePayment ? bi('Receipt Date', 'রসিদের তারিখ', lang) : bi('Issue Date', 'ইস্যুর তারিখ', lang)}
                </label>
                <input
                  id="pd"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>

              <div className="collect-field">
                <label htmlFor="pr">{bi('Remarks / Transaction Ref (Optional)', 'মন্তব্য / লেনদেন নম্বর (ঐচ্ছিক)', lang)}</label>
                <input
                  id="pr"
                  placeholder={bi('e.g. bKash TrxID or remarks', 'যেমন: বিকাশ TrxID বা মন্তব্য', lang)}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </div>
            </div>

            <div className="collect-foot">
              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                {bi(
                  `${lines.length} line${lines.length === 1 ? '' : 's'} ready · `,
                  `${fmtNum(lines.length, lang)}টি খাত প্রস্তুত · `,
                  lang,
                )}
                {immediatePayment
                  ? bi('Sequential receipt number assigned as Paid.', 'পরিশোধিত হিসেবে ধারাবাহিক রসিদ নম্বর দেওয়া হবে।', lang)
                  : bi('Sequential challan number assigned as Unpaid.', 'অপরিশোধিত হিসেবে ধারাবাহিক চালান নম্বর দেওয়া হবে।', lang)}
              </span>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button
                  type="button"
                  className="ghost"
                  style={{ marginTop: 0 }}
                  onClick={resetFilters}
                  disabled={submitting}
                >
                  {tr('Clear', lang)}
                </button>
                <button
                  type="button"
                  style={{ marginTop: 0 }}
                  disabled={submitting || busy || !lines.length || (collectingTotal <= 0 && collectingDiscount <= 0)}
                  onClick={submit}
                >
                  {submitting
                    ? (immediatePayment
                      ? bi('Issuing Receipt…', 'রসিদ ইস্যু হচ্ছে…', lang)
                      : bi('Issuing Challan…', 'চালান ইস্যু হচ্ছে…', lang))
                    : immediatePayment
                      ? bi(`Collect ৳${fmtMoney(collectingTotal, lang)} & Issue Receipt`, `৳${fmtMoney(collectingTotal, lang)} আদায় ও রসিদ ইস্যু`, lang)
                      : bi(`Issue Unpaid Challan (৳${fmtMoney(collectingTotal, lang)})`, `অপরিশোধিত চালান ইস্যু (৳${fmtMoney(collectingTotal, lang)})`, lang)}
                </button>
              </div>
            </div>
          </div>
        )}

        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
