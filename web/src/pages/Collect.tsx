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
  freqBadgeLabel,
  groupCollectables,
  initialBuilderRows,
  qtyPresetsFor,
  qtyUnitLabel,
  selectedPeriodSummary,
} from '../data/collectbuilder';
import {
  type Collectable,
  type FeeHead,
  type PaymentLine,
  collectPayment,
  collectablesFor,
  currentYear,
  listFeeHeads,
  money,
} from '../data/fees';
import { type StudentDetail, findStudents } from '../data/people';
import { effectivePrivilege, explainPrivilege } from '../data/privileges';
import { normalizeSessionYear, sessionPickYears } from '../data/session';
import { matchesStudent, searchNeedle } from '../data/studentsearch';
import { isFeeEligibleStudent, normalStudentStatus } from '../data/studentstatus';

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function Collect() {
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

  // Payment details
  const [immediatePayment, setImmediatePayment] = useState(true);
  const [method, setMethod] = useState('Cash');
  const [date, setDate] = useState(todayInDhaka());
  const [remarks, setRemarks] = useState('');

  const [loadingRoster, setLoadingRoster] = useState(true);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState('');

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
          setProblem('No class is assigned to you yet. Ask an administrator to assign your class.');
        }
        setHeads(fh.filter((h) => h.active !== false));
        setSchoolSettings(settings);
        setSessionLabel(settings?.sessionLabel);
        if (activeYear) setYear(activeYear);
      })
      .catch(() => setProblem('Could not load classes and students.'))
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
    collectablesFor(student, year)
      .then((cs) => {
        if (!live) return;
        setCollectables(cs);
        setRows(initialBuilderRows(groupCollectables(cs)));
      })
      .catch(() => {
        if (live) setProblem('Could not load fee items for this student.');
      })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [student, year]);

  const groups = useMemo(() => groupCollectables(collectables), [collectables]);
  const summary = useMemo(() => annualSummaryFor(groups), [groups]);

  const paidGroupsCount = groups.filter((g) => g.isFullyPaid).length;
  const visibleGroups = hidePaid ? groups.filter((g) => !g.isFullyPaid) : groups;
  const selectableGroups = visibleGroups.filter((g) => !g.isFullyPaid);

  const allVisibleChecked =
    (selectableGroups.length > 0 || customItems.length > 0) &&
    selectableGroups.every((g) => rows[g.head.feeHeadId]?.checked) &&
    customItems.every((c) => c.checked);

  function toggleAllVisible(on: boolean) {
    setRows((prev) => {
      const next = { ...prev };
      for (const g of selectableGroups) {
        const cur = next[g.head.feeHeadId] ?? {
          checked: false,
          unitRate: g.baseRate.toFixed(2),
          qty: String(g.defaultQty),
          discount: '0',
        };
        const curQty = Number(cur.qty) || 0;
        next[g.head.feeHeadId] = {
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
        next[g.head.feeHeadId] = {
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
      out.push(...expandGroupToLines(g, rows[g.head.feeHeadId], year));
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
      setProblem('Select a student first.');
      return;
    }
    if (!lines.length) {
      setProblem('Select at least one fee item with an amount greater than 0.');
      return;
    }
    if (collectingTotal <= 0 && collectingDiscount <= 0) {
      setProblem('The total is zero — nothing would be collected.');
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
      setProblem('That payment was refused. Only the head or the accounts user may collect fees.');
      setSubmitting(false);
    }
  }

  return (
    <div className="wrap">
      <div className="collect-head">
        <div>
          <Link to="/fees/receipts" className="collect-back">← Back to Receipts</Link>
          <h1>Collect Student Fee &amp; Issue Receipt</h1>
          <p className="collect-head-sub">
            Bill multiple fee items (Tuition, Session, Exams, Lab) and collect full or partial payments cleanly
          </p>
        </div>
        <Link
          to={student ? `/students/${student.studentId}/fees` : '/fees/dues'}
          className="collect-btn-outline"
        >
          {student ? 'View Student Fee Statement' : 'View Class Dues'}
        </Link>
      </div>

      <div className="card">
        {/* 1. Select Session & Student */}
        <div className="collect-box">
          <div className="collect-box-bar">
            <span className="collect-box-title">Select Session &amp; Student</span>
            <button type="button" className="collect-btn-sm" onClick={resetFilters}>
              Reset Filters
            </button>
          </div>

          <div className="collect-grid-5">
            <div className="collect-field">
              <label htmlFor="cy">Session</label>
              <select id="cy" value={year} onChange={(e) => setYear(e.target.value)}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="ccl">Class / Grade</label>
              <select id="ccl" value={className} onChange={(e) => pickClass(e.target.value)}>
                {(!isClassTeacherOnly || classNames.length > 1) && (
                  <option value="">{isClassTeacherOnly ? 'All My Classes' : 'All Classes'}</option>
                )}
                {classNames.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="cse">Section</label>
              <select id="cse" value={classId} onChange={(e) => pickSection(e.target.value)}>
                {(!isClassTeacherOnly || sectionOptions.length > 1) && (
                  <option value="">{isClassTeacherOnly ? 'All My Sections' : 'All Sections'}</option>
                )}
                {sectionOptions.map((c) => (
                  <option key={c.classId} value={c.classId}>
                    {className ? (c.section || c.displayName) : c.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="cgr">Group</label>
              <select
                id="cgr"
                value={groupFilter}
                disabled={groupOptions.length === 0}
                onChange={(e) => { setGroupFilter(e.target.value); setRollFilter(''); }}
              >
                <option value="">{groupOptions.length ? 'All Groups' : 'All Groups (N/A)'}</option>
                {groupOptions.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="crl">Roll No</label>
              <select id="crl" value={rollFilter} onChange={(e) => pickRoll(e.target.value)}>
                <option value="">All Rolls</option>
                {rollOptions.map(([roll, list]) => (
                  <option key={roll} value={String(roll)}>
                    {list.length === 1
                      ? `Roll #${roll} — ${list[0].fullName}`
                      : `Roll #${roll} (${list.length} students)`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="collect-grid-2">
            <div className="collect-field">
              <label htmlFor="cst">
                <span>Student</span>
                <span className="collect-badge info">
                  {matchingStudents.length} {matchingStudents.length === 1 ? 'student' : 'students'}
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
                    ? 'Loading students…'
                    : matchingStudents.length
                      ? '--------- Select Student ---------'
                      : 'No matching students found'}
                </option>
                {matchingStudents.map((s) => (
                  <option key={s.studentId} value={s.studentId}>
                    Roll #{s.rollNo} — {s.fullName} ({s.className} - {s.section}
                    {s.groupName ? `, ${s.groupName}` : ''})
                    {s.regNo ? ` [Reg: ${s.regNo}]` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="collect-field">
              <label htmlFor="cq">Quick Search</label>
              <input
                id="cq"
                autoComplete="off"
                placeholder="Name, Reg# or Roll..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {year !== currentYear() && (
            <p style={{ color: 'var(--muted)', fontSize: 12.5, margin: '10px 0 0' }}>
              {year} is a past session. Rates are read from the student&apos;s current class card — verify before collecting arrears.
            </p>
          )}

          {student && (
            <>
              <div className="collect-strip">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--muted)' }}>Category:</span>
                  <span className={`collect-badge ${privBadgeClass}`}>{privilege}</span>
                  {!isFeeEligibleStudent(student) && (
                    <span className="collect-badge bad">
                      {normalStudentStatus(student)} — excluded from fees
                    </span>
                  )}
                  <span className="collect-badge">
                    {student.className} - {student.section} • Roll #{student.rollNo}
                    {student.groupName ? ` • ${student.groupName}` : ''}
                    {student.admissionDate ? ` • Admitted ${student.admissionDate}` : ''}
                  </span>
                </div>
                <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>
                  {explainPrivilege(privilege)}
                </span>
              </div>

              <div className="collect-strip">
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--ink)' }}>
                    Annual Fee Status ({year})
                  </div>
                  <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                    Net Expected: <strong style={{ color: 'var(--ink)' }}>৳{money(summary.netAnnualTotal)}</strong>
                    {' • '}
                    Paid to Date: <strong style={{ color: 'var(--accent)' }}>৳{money(summary.totalPaid)}</strong>
                    {summary.totalDiscount > 0 && (
                      <>
                        {' • '}
                        Discount: <strong>৳{money(summary.totalDiscount)}</strong>
                      </>
                    )}
                    {' • '}
                    Remaining Due: <strong style={{ color: summary.remainingDue > 0 ? 'var(--bad)' : 'var(--accent)' }}>৳{money(summary.remainingDue)}</strong>
                  </div>
                </div>
                {summary.remainingDue > 0 && (
                  <button
                    type="button"
                    className="collect-btn-sm primary"
                    onClick={fillRemainingFees}
                  >
                    Fill Remaining Year Fees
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
            Fee Items &amp; Breakdown
          </span>
        </div>

        <div className="collect-builder">
          <div className="collect-builder-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)' }}>
                Select the fee items to collect (Monthly tuition, Session, Exams, Lab):
              </span>
              {paidGroupsCount > 0 && (
                <label className="collect-switch">
                  <input
                    type="checkbox"
                    checked={hidePaid}
                    onChange={(e) => setHidePaid(e.target.checked)}
                  />
                  <span>Hide fees already paid</span>
                  {hidePaid && (
                    <span className="collect-badge">{paidGroupsCount} paid hidden</span>
                  )}
                </label>
              )}
            </div>

            {student && (
              <button type="button" className="collect-btn-sm" onClick={addCustomItem}>
                + Add Custom Fee Item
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
                      title="Select/Deselect All"
                      onChange={(e) => toggleAllVisible(e.target.checked)}
                    />
                  </th>
                  <th>Fee Item / Category</th>
                  <th style={{ width: 120, textAlign: 'right' }}>Base Rate (৳)</th>
                  <th style={{ width: 195, textAlign: 'center' }}>Qty / Months / Terms</th>
                  <th style={{ width: 125, textAlign: 'right' }}>Discount (৳)</th>
                  <th style={{ width: 125, textAlign: 'right' }}>Subtotal (৳)</th>
                </tr>
              </thead>
              <tbody>
                {!student && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '26px 12px', color: 'var(--muted)' }}>
                      Please select a student above to load class fee items.
                    </td>
                  </tr>
                )}
                {student && busy && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '22px 12px', color: 'var(--muted)' }}>
                      Loading fee items for {student.fullName}…
                    </td>
                  </tr>
                )}
                {student && !busy && visibleGroups.length === 0 && customItems.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '22px 12px', color: 'var(--muted)' }}>
                      {groups.length === 0
                        ? `No fee rates are set for ${student.className} in ${year}. Set them under Fee setup or add a custom item.`
                        : 'Every fee item for this session is already paid. Uncheck "Hide fees already paid" to review them.'}
                    </td>
                  </tr>
                )}

                {student && !busy && visibleGroups.map((g) => {
                  const row = rows[g.head.feeHeadId] ?? {
                    checked: false,
                    unitRate: g.baseRate.toFixed(2),
                    qty: String(g.defaultQty),
                    discount: '0',
                  };
                  const totals = g.isFullyPaid
                    ? { gross: 0, discount: 0, subtotal: 0 }
                    : calcRowTotals(row);
                  const presets = qtyPresetsFor(g);
                  const freq = freqBadgeLabel(g.head.frequency);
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
                    <tr key={g.head.feeHeadId} className={g.isFullyPaid ? 'is-paid' : undefined}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={!g.isFullyPaid && row.checked}
                          disabled={g.isFullyPaid}
                          title={g.isFullyPaid ? 'Already fully paid for this session' : `Include ${g.head.headName}`}
                          onChange={(e) => updateRow(g.head.feeHeadId, {
                            checked: e.target.checked,
                            qty: e.target.checked && qtyNum <= 0 ? String(g.defaultQty || 1) : row.qty,
                          })}
                        />
                      </td>
                      <td>
                        <div className="collect-item-meta">
                          <span className="collect-item-title">{g.head.headName}</span>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {g.isFullyPaid ? (
                              <span className="collect-badge accent">
                                Already Paid ({g.paidPeriodsCount}/{g.periods.length})
                              </span>
                            ) : (g.paidAmount > 0 || g.paidDiscount > 0) ? (
                              <span className="collect-badge info">
                                ৳{money(g.paidAmount + g.paidDiscount)} Paid • ৳{money(g.remainingAmount)} Left
                              </span>
                            ) : null}
                            <span className={`collect-badge ${freqClass}`}>{freq}</span>
                          </div>
                        </div>
                        <div className="collect-item-sub">
                          {selectedPeriodSummary(g, row.checked ? qtyNum : 0)}
                          {g.waivedPerUnit > 0 && (
                            <span> · ৳{money(g.waivedPerUnit)}/unit privilege waiver applied</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label={`rate ${g.head.headName}`}
                          style={{ textAlign: 'right' }}
                          disabled={g.isFullyPaid}
                          value={row.unitRate}
                          onChange={(e) => updateRow(g.head.feeHeadId, { unitRate: e.target.value })}
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={g.remainingQty}
                            aria-label={`qty ${g.head.headName}`}
                            style={{ width: 68, textAlign: 'center' }}
                            disabled={g.isFullyPaid}
                            value={row.qty}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const n = Number(raw);
                              const clamped = raw !== '' && Number.isFinite(n) && n > g.remainingQty
                                ? String(g.remainingQty)
                                : raw;
                              updateRow(g.head.feeHeadId, {
                                qty: clamped,
                                checked: Number(clamped) > 0,
                              });
                            }}
                          />
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {qtyUnitLabel(g.head.frequency)}
                          </span>
                        </div>
                        {presets.length > 0 && (
                          <div className="collect-presets">
                            {presets.map((pr) => (
                              <button
                                key={pr.label}
                                type="button"
                                className={`collect-preset ${pr.primary ? 'primary' : ''}`}
                                onClick={() => updateRow(g.head.feeHeadId, {
                                  checked: true,
                                  qty: String(pr.qty),
                                })}
                              >
                                {pr.label}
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
                          aria-label={`discount ${g.head.headName}`}
                          style={{ textAlign: 'right' }}
                          disabled={g.isFullyPaid || !row.checked}
                          value={row.discount}
                          onChange={(e) => updateRow(g.head.feeHeadId, { discount: e.target.value })}
                        />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--ink)' }}>
                        ৳{money(row.checked ? totals.subtotal : 0)}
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
                            aria-label="Custom fee head"
                            style={{ flex: '1 1 130px' }}
                            value={item.feeHeadId}
                            onChange={(e) => updateCustom(item.id, { feeHeadId: e.target.value })}
                          >
                            {heads.map((h) => (
                              <option key={h.feeHeadId} value={h.feeHeadId}>{h.headName}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            aria-label="Custom fee period"
                            placeholder="HALF_YEARLY-2026"
                            style={{ flex: '1 1 130px' }}
                            value={item.periodLabel}
                            onChange={(e) => updateCustom(item.id, { periodLabel: e.target.value })}
                          />
                          <button
                            type="button"
                            className="collect-btn-sm danger"
                            title="Remove custom item"
                            onClick={() => removeCustom(item.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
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
                            style={{ width: 68, textAlign: 'center' }}
                            value={item.qty}
                            onChange={(e) => updateCustom(item.id, { qty: e.target.value })}
                          />
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>Qty</span>
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          style={{ textAlign: 'right' }}
                          disabled={!item.checked}
                          value={item.discount}
                          onChange={(e) => updateCustom(item.id, { discount: e.target.value })}
                        />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--ink)' }}>
                        ৳{money(item.checked ? totals.subtotal : 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5} style={{ textAlign: 'right', color: 'var(--ink-soft)' }}>
                    Multi-Item Calculated Total:
                  </td>
                  <td style={{ textAlign: 'right', color: 'var(--ink)' }}>
                    ৳{money(collectingTotal)}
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
                <span style={{ color: 'var(--muted)' }}>Session Remaining:</span>{' '}
                <strong>৳{money(summary.remainingDue)}</strong>
                <span style={{ margin: '0 8px', color: 'var(--muted)' }}>•</span>
                <span style={{ color: 'var(--muted)' }}>
                  {immediatePayment ? 'Collecting Now:' : 'Challan Billed:'}
                </span>{' '}
                <strong style={{ color: immediatePayment ? 'var(--accent)' : 'var(--bad)' }}>
                  ৳{money(collectingTotal)}
                </strong>
                {collectingDiscount > 0 && (
                  <>
                    <span style={{ margin: '0 8px', color: 'var(--muted)' }}>•</span>
                    <span style={{ color: 'var(--muted)' }}>Discount:</span>{' '}
                    <strong>৳{money(collectingDiscount)}</strong>
                  </>
                )}
                <span style={{ margin: '0 8px', color: 'var(--muted)' }}>•</span>
                <span style={{ color: 'var(--muted)' }}>
                  {immediatePayment ? 'Balance After:' : 'Balance If Paid:'}
                </span>{' '}
                <strong style={{ color: balanceAfter > 0 ? 'var(--bad)' : 'var(--accent)' }}>
                  ৳{money(balanceAfter)}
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
                  ? 'NONE SELECTED'
                  : !immediatePayment
                    ? 'UNPAID CHALLAN'
                    : balanceAfter === 0
                      ? 'SETTLED IN FULL'
                      : 'PARTIAL COLLECTION'}
              </span>
            </div>

            <div className={`collect-pay-mode ${!immediatePayment ? 'is-unpaid' : ''}`}>
              <label className="collect-pay-toggle">
                <input
                  type="checkbox"
                  checked={immediatePayment}
                  onChange={(e) => setImmediatePayment(e.target.checked)}
                />
                <span>Immediate payment (mark as Paid)</span>
              </label>
              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                {immediatePayment
                  ? 'Paid now — updates student balance and collection totals immediately.'
                  : 'Unpaid mode — issues a 3-Part Challan marked Unpaid until collected later.'}
              </span>
            </div>

            <div className="collect-grid-pay">
              <div className="collect-field">
                <label htmlFor="pm">Payment Method</label>
                <select id="pm" value={method} onChange={(e) => setMethod(e.target.value)}>
                  {['Cash', 'bKash', 'Nagad', 'Bank', 'Card'].map((x) => (
                    <option key={x} value={x}>{x}</option>
                  ))}
                </select>
              </div>

              <div className="collect-field">
                <label htmlFor="pd">{immediatePayment ? 'Receipt Date' : 'Issue Date'}</label>
                <input
                  id="pd"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>

              <div className="collect-field">
                <label htmlFor="pr">Remarks / Transaction Ref (Optional)</label>
                <input
                  id="pr"
                  placeholder="e.g. bKash TrxID or remarks"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </div>
            </div>

            <div className="collect-foot">
              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                {lines.length} line{lines.length === 1 ? '' : 's'} ready ·{' '}
                {immediatePayment
                  ? 'Sequential receipt number assigned as Paid.'
                  : 'Sequential challan number assigned as Unpaid.'}
              </span>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button
                  type="button"
                  className="ghost"
                  style={{ marginTop: 0 }}
                  onClick={resetFilters}
                  disabled={submitting}
                >
                  Clear
                </button>
                <button
                  type="button"
                  style={{ marginTop: 0 }}
                  disabled={submitting || busy || !lines.length || (collectingTotal <= 0 && collectingDiscount <= 0)}
                  onClick={submit}
                >
                  {submitting
                    ? (immediatePayment ? 'Issuing Receipt…' : 'Issuing Challan…')
                    : immediatePayment
                      ? `Collect ৳${money(collectingTotal)} & Issue Receipt`
                      : `Issue Unpaid Challan (৳${money(collectingTotal)})`}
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
