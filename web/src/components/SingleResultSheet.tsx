import { Fragment } from 'react';
import { shortPart, signed } from '../data/progress';
import { gpaText } from '../data/grading';
import type { PublicPaper, PublicResult, PublicSubject } from '../data/publicsite';
import {
  bi,
  fmtNum,
  schoolAddressFor,
  schoolNameFor,
  studentDisplayName,
  subjectDisplayName,
  tr,
  trClassName,
  trExamName,
  trPart,
  useLang,
  type Lang,
} from '../i18n';

export type SingleResultSheetProps = {
  schoolName?: string;
  schoolNameBn?: string;
  schoolAddress?: string;
  schoolAddressBn?: string;
  schoolEiin?: string;
  headTeacher?: string;
  sessionLabel?: string;
  title: string;
  examLabel: string;
  student: {
    fullName: string;
    fullNameBn?: string;
    rollNo: number | string;
    classLabel: string;
    groupName?: string;
    regNo?: string;
    fatherName?: string;
  };
  partLabels: string[];
  subjects: PublicSubject[];
  summary: {
    total: number | null;
    fullMarks?: number | null;
    gpa: number | null;
    letter: string;
    position: number | null;
    outOf?: number;
    resultLabel?: string;
    attendancePercent?: number | null;
    attendanceMarked?: number | null;
    attendancePresent?: number | null;
    attendanceAbsent?: number | null;
    attendanceAbsentPercent?: number | null;
  };
  incomplete: boolean;
  failed: string[];
  earlier?: PublicResult | null;
};

const bd = { border: '1px solid #000', padding: '4px 6px' } as const;
const bdC = { ...bd, textAlign: 'center' } as const;
const bdExamL = { ...bdC, borderLeft: '2.5px solid #000' } as const;
const bdExamR = { ...bdC, borderRight: '2.5px solid #000' } as const;

const num = (n: number | null | undefined, lang: Lang) =>
  n === null || n === undefined ? '—' : fmtNum(n, lang);

const PART_ORDER = ['MCQ', 'CQ', 'PRACTICAL', 'WRITTEN'];
const partRank = (label: string): number => {
  const i = PART_ORDER.indexOf(label);
  return i === -1 ? PART_ORDER.length : i;
};

function mergeLabels(a: readonly string[], b: readonly string[]): string[] {
  const seen = new Set<string>([...a, ...b]);
  return [...seen].sort((x, y) => partRank(x) - partRank(y) || x.localeCompare(y));
}

function changeNode(n: number | null, lang: Lang) {
  if (n === null) return <span style={{ color: 'var(--muted)' }}>—</span>;
  if (n > 0) return <span style={{ color: '#0a730a', fontWeight: 700 }}>&#9650; +{fmtNum(n, lang)}</span>;
  if (n < 0) return <span style={{ color: '#c00000', fontWeight: 700 }}>&#9660; {fmtNum(n, lang)}</span>;
  return <span style={{ color: '#666' }}>{fmtNum(0, lang)}</span>;
}

const subjectKey = (s: PublicSubject) => s.subjectId || s.name.trim().toLowerCase();

function subjectTotalMark(s: PublicSubject | undefined): number | null {
  if (!s) return null;
  if (s.absent) return 0;
  return s.marks !== null && s.marks !== undefined && Number.isFinite(s.marks) ? s.marks : null;
}

/**
 * Student result sheet laid out in full Progress Report detail:
 * letterhead, bordered student info box, single-exam or side-by-side
 * (earlier vs current exam) subject/paper/component breakdown with class
 * highest marks, summary table, and signature line.
 */
export default function SingleResultSheet({
  schoolName,
  schoolNameBn,
  schoolAddress,
  schoolAddressBn,
  schoolEiin,
  sessionLabel,
  title,
  examLabel,
  student,
  partLabels,
  subjects,
  summary,
  incomplete,
  failed,
  earlier,
}: SingleResultSheetProps) {
  const lang = useLang();
  const showGroup = Boolean(student.groupName);
  const showReg = Boolean(student.regNo);
  const showFather = Boolean(student.fatherName);

  const bio = (label: string, value: string | number | undefined) => (
    <>
      <td style={{ ...bd, width: '16%' }}>{label}</td>
      <td style={{ ...bd, width: '34%' }}>
        {value === undefined || value === '' ? '—' : value}
      </td>
    </>
  );

  const classLabelText = student.classLabel.includes(' - ')
    ? student.classLabel
        .split(' - ')
        .map((part, i) => (i === 0 ? trClassName(part, lang) : part))
        .join(' - ')
    : trClassName(student.classLabel, lang);

  const bioRows: [string, string | number | undefined, string, string | number | undefined][] = [
    [tr('Name', lang), studentDisplayName(student, lang), tr('Roll', lang), fmtNum(student.rollNo, lang)],
    [
      tr('Class', lang),
      classLabelText,
      showGroup ? tr('Group', lang) : tr('Reg No', lang),
      showGroup ? (student.groupName ? tr(student.groupName, lang) : '—') : (showReg ? fmtNum(student.regNo, lang) : '—'),
    ],
  ];
  if (showGroup && (showReg || showFather)) {
    bioRows.push([tr('Reg No', lang), fmtNum(student.regNo, lang), tr('Father', lang), student.fatherName]);
  } else if (!showGroup && showFather) {
    bioRows.push([tr('Father', lang), student.fatherName, '', '']);
  }

  const posText = summary.position !== null
    ? (summary.outOf && summary.outOf > 0
      ? bi(`${summary.position} of ${summary.outOf}`, `${fmtNum(summary.outOf, lang)} জনের মধ্যে ${fmtNum(summary.position, lang)}`, lang)
      : fmtNum(summary.position, lang))
    : '—';
  const rawResultText = summary.resultLabel
    ?? (incomplete ? '—' : failed.length ? 'Failed' : 'Passed');
  const isFailed = rawResultText === 'Failed' || rawResultText === 'FAIL';
  const isPassed = rawResultText === 'Passed' || rawResultText === 'PASS';
  const resultText = rawResultText === '—'
    ? '—'
    : (isFailed ? bi('Failed', 'অকৃতকার্য', lang) : isPassed ? bi('Passed', 'উত্তীর্ণ', lang) : tr(rawResultText, lang));

  const labels = earlier
    ? mergeLabels(earlier.partLabels ?? [], partLabels)
    : partLabels;

  const hasHigh = (list: readonly PublicSubject[]) =>
    list.some(
      (s) =>
        (s.highest !== undefined && s.highest !== null) ||
        (s.papers ?? []).some((p) => p.highest !== undefined && p.highest !== null),
    );

  // Pair subjects from `earlier` and `subjects` when comparing two exams
  const pairedSubjects: { key: string; before?: PublicSubject; after?: PublicSubject }[] = [];
  if (earlier) {
    const mapAfter = new Map(subjects.map((s) => [subjectKey(s), s]));
    const seenKeys = new Set<string>();
    for (const s of earlier.subjects) {
      const k = subjectKey(s);
      seenKeys.add(k);
      pairedSubjects.push({ key: k, before: s, after: mapAfter.get(k) });
    }
    for (const s of subjects) {
      const k = subjectKey(s);
      if (seenKeys.has(k)) continue;
      pairedSubjects.push({ key: k, after: s });
    }
  }

  const showFull = earlier
    ? pairedSubjects.some((p) => (p.before?.fullMarks ?? p.after?.fullMarks) !== undefined)
    : subjects.some((s) => s.fullMarks !== undefined);
  const showHigh = earlier
    ? hasHigh(earlier.subjects) || hasHigh(subjects)
    : hasHigh(subjects);

  const earlierLabel = earlier ? trExamName(`${earlier.examName} ${earlier.examYear}`, lang) : '';
  const displayExamLabel = trExamName(examLabel, lang);
  const earlierPosText = earlier && earlier.position !== null
    ? (earlier.outOf > 0
      ? bi(`${earlier.position} of ${earlier.outOf}`, `${fmtNum(earlier.outOf, lang)} জনের মধ্যে ${fmtNum(earlier.position, lang)}`, lang)
      : fmtNum(earlier.position, lang))
    : '—';
  const rawEarlierResult = earlier
    ? (earlier.resultLabel ?? (earlier.incomplete ? '—' : earlier.failed.length ? 'Failed' : 'Passed'))
    : '—';
  const earlierFailed = rawEarlierResult === 'Failed' || rawEarlierResult === 'FAIL';
  const earlierPassed = rawEarlierResult === 'Passed' || rawEarlierResult === 'PASS';
  const earlierResultText = rawEarlierResult === '—'
    ? '—'
    : (earlierFailed ? bi('Failed', 'অকৃতকার্য', lang) : earlierPassed ? bi('Passed', 'উত্তীর্ণ', lang) : tr(rawEarlierResult, lang));
  const gpaChange = earlier && earlier.gpa !== null && summary.gpa !== null && !earlier.incomplete && !incomplete
    ? summary.gpa - earlier.gpa
    : null;

  const sideSpan = (showHigh ? 1 : 0) + labels.length + 2;
  const displayTitle = earlier ? tr('Progress Report', lang) : tr(title, lang);

  return (
    <div className="print-sheet prog-box">
      <div className="pr-head" style={{
        textAlign: 'center', borderBottom: '1px solid #000', paddingBottom: 8,
      }}>
        <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>
          {schoolNameFor(schoolName, schoolNameBn, lang) || tr('School', lang)}
        </div>
        {(schoolAddress || schoolAddressBn || schoolEiin) && (
          <div style={{ fontSize: 12.5, marginTop: 2 }}>
            {[
              schoolAddressFor(schoolAddress, schoolAddressBn, lang),
              schoolEiin ? `EIIN: ${fmtNum(schoolEiin, lang)}` : '',
            ].filter(Boolean).join(' · ')}
          </div>
        )}
        {sessionLabel && (
          <div style={{ fontSize: 12.5, marginTop: 2 }}>{tr(`Session ${sessionLabel}`, lang)}</div>
        )}
        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: 1, marginTop: 6 }}>
          {displayTitle}
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
          {earlier ? `${earlierLabel} ${bi('vs', 'বনাম', lang)} ${displayExamLabel}` : displayExamLabel}
        </div>
      </div>

      <table className="pr-bio" style={{ width: '100%', marginTop: 10, borderCollapse: 'collapse', fontSize: 13.5, fontWeight: 700 }}>
        <tbody>
          {bioRows.map(([l1, v1, l2, v2], idx) => (
            <tr key={idx}>
              {bio(l1, v1)}
              {l2 ? bio(l2, v2) : <><td style={bd} /><td style={bd} /></>}
            </tr>
          ))}
        </tbody>
      </table>

      {earlier ? (
        <table className="pr-subj" style={{
          width: '100%', marginTop: 10, borderCollapse: 'collapse', fontSize: 12.5, fontWeight: 700,
        }}>
          <thead>
            <tr>
              <th rowSpan={2} style={bd}>{tr('Subject', lang)}</th>
              {showFull && <th rowSpan={2} style={bdC}>{bi('Full', 'পূর্ণমান', lang)}</th>}
              <th colSpan={sideSpan} style={bdExamR}>{earlierLabel}</th>
              <th colSpan={sideSpan} style={bdExamL}>{displayExamLabel}</th>
              <th rowSpan={2} style={bdC}>{tr('Change', lang)}</th>
            </tr>
            <tr>
              {[0, 1].map((side) => (
                <Fragment key={side}>
                  {showHigh && (
                    <th style={side === 1 ? bdExamL : bdC} title={bi('Highest marks in section', 'শাখার সর্বোচ্চ নম্বর', lang)}>{tr('Highest', lang)}</th>
                  )}
                  {labels.map((l, i) => (
                    <th
                      key={`${side}-${l}`}
                      style={!showHigh && i === 0 && side === 1 ? bdExamL : bdC}
                    >
                      {lang === 'bn' ? trPart(l, lang) : shortPart(l)}
                    </th>
                  ))}
                  <th style={!showHigh && labels.length === 0 && side === 1 ? bdExamL : bdC}>{tr('Total', lang)}</th>
                  <th style={side === 0 ? bdExamR : bdC}>{tr('Grade', lang)}</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {pairedSubjects.map(({ key, before, after }) => {
              const rep = after ?? before!;
              const optTag = rep.isOptional ? ` (${bi('4th', '৪র্থ', lang)})` : '';
              const nameLabel = `${subjectDisplayName(rep.name, lang)}${optTag}`;
              const bPapers = before?.papers ?? [];
              const aPapers = after?.papers ?? [];
              const paperNames: string[] = [];
              for (const p of [...bPapers, ...aPapers]) {
                if (!paperNames.includes(p.paperName)) paperNames.push(p.paperName);
              }
              const bTot = subjectTotalMark(before);
              const aTot = subjectTotalMark(after);
              const diffVal = bTot !== null && aTot !== null ? aTot - bTot : null;

              const renderSideTotal = (sub: PublicSubject | undefined, tot: number | null) => {
                if (!sub) return '—';
                if (sub.absent) return <span style={{ color: 'var(--bad)' }}>{tr('Absent', lang)}</span>;
                return (
                  <>
                    {!labels.length && sub.paperMarks && sub.paperMarks.length > 1 && (
                      <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                        {sub.paperMarks.map((m) => (m === null ? '—' : fmtNum(m, lang))).join(' + ')}
                      </div>
                    )}
                    <div>{num(tot, lang)}</div>
                  </>
                );
              };

              if (paperNames.length >= 2) {
                const rowSpan = paperNames.length;
                const bMap = new Map<string, PublicPaper>(bPapers.map((p) => [p.paperName, p]));
                const aMap = new Map<string, PublicPaper>(aPapers.map((p) => [p.paperName, p]));
                return paperNames.map((pName, pIdx) => {
                  const pb = bMap.get(pName);
                  const pa = aMap.get(pName);
                  const full = pa?.fullMarks ?? pb?.fullMarks;
                  return (
                    <tr key={`${key}-${pName}`}>
                      <td style={bd}>{subjectDisplayName(pName, lang)}</td>
                      {showFull && <td style={bdC}>{num(full, lang)}</td>}

                      {showHigh && <td style={bdC}>{num(pb?.highest, lang)}</td>}
                      {labels.length > 0 && (
                        pb?.hasParts ? (
                          labels.map((l) => <td key={`b-${l}`} style={bdC}>{num(pb.parts?.[l], lang)}</td>)
                        ) : (
                          <td colSpan={labels.length} style={bdC}>{num(pb?.marks, lang)}</td>
                        )
                      )}
                      {pIdx === 0 && (
                        <>
                          <td rowSpan={rowSpan} style={bdC}>{renderSideTotal(before, bTot)}</td>
                          <td
                            rowSpan={rowSpan}
                            style={{ ...bdExamR, color: before?.letter === 'F' ? 'var(--bad)' : undefined }}
                          >
                            {before?.letter || '—'}
                          </td>
                        </>
                      )}

                      {showHigh && <td style={bdExamL}>{num(pa?.highest, lang)}</td>}
                      {labels.length > 0 && (
                        pa?.hasParts ? (
                          labels.map((l, i) => (
                            <td key={`a-${l}`} style={!showHigh && i === 0 ? bdExamL : bdC}>
                              {num(pa.parts?.[l], lang)}
                            </td>
                          ))
                        ) : (
                          <td colSpan={labels.length} style={!showHigh ? bdExamL : bdC}>
                            {num(pa?.marks, lang)}
                          </td>
                        )
                      )}
                      {pIdx === 0 && (
                        <>
                          <td
                            rowSpan={rowSpan}
                            style={!showHigh && labels.length === 0 ? bdExamL : bdC}
                          >
                            {renderSideTotal(after, aTot)}
                          </td>
                          <td
                            rowSpan={rowSpan}
                            style={{ ...bdC, color: after?.letter === 'F' ? 'var(--bad)' : undefined }}
                          >
                            {after?.letter || '—'}
                          </td>
                          <td rowSpan={rowSpan} style={bdC}>{changeNode(diffVal, lang)}</td>
                        </>
                      )}
                    </tr>
                  );
                });
              }

              return (
                <tr key={key}>
                  <td style={bd}>{nameLabel}</td>
                  {showFull && <td style={bdC}>{num(after?.fullMarks ?? before?.fullMarks, lang)}</td>}

                  {showHigh && <td style={bdC}>{num(before?.highest, lang)}</td>}
                  {labels.map((l) => (
                    <td key={`b-${l}`} style={bdC}>{num(before?.parts?.[l], lang)}</td>
                  ))}
                  <td style={bdC}>{renderSideTotal(before, bTot)}</td>
                  <td style={{ ...bdExamR, color: before?.letter === 'F' ? 'var(--bad)' : undefined }}>
                    {before?.letter || '—'}
                  </td>

                  {showHigh && <td style={bdExamL}>{num(after?.highest, lang)}</td>}
                  {labels.map((l, i) => (
                    <td key={`a-${l}`} style={!showHigh && i === 0 ? bdExamL : bdC}>
                      {num(after?.parts?.[l], lang)}
                    </td>
                  ))}
                  <td style={!showHigh && labels.length === 0 ? bdExamL : bdC}>
                    {renderSideTotal(after, aTot)}
                  </td>
                  <td style={{ ...bdC, color: after?.letter === 'F' ? 'var(--bad)' : undefined }}>
                    {after?.letter || '—'}
                  </td>
                  <td style={bdC}>{changeNode(diffVal, lang)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <table className="pr-subj" style={{
          width: '100%', marginTop: 10, borderCollapse: 'collapse', fontSize: 12.5, fontWeight: 700,
        }}>
          <thead>
            <tr>
              <th style={bd}>{tr('Subject', lang)}</th>
              {showFull && <th style={bdC}>{bi('Full', 'পূর্ণমান', lang)}</th>}
              {showHigh && <th style={bdC} title={bi('Highest marks in section', 'শাখার সর্বোচ্চ নম্বর', lang)}>{tr('Highest', lang)}</th>}
              {labels.map((l) => (
                <th key={l} style={bdC}>{lang === 'bn' ? trPart(l, lang) : shortPart(l)}</th>
              ))}
              <th style={bdC}>{tr('Total', lang)}</th>
              <th style={bdC}>{tr('Grade', lang)}</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((s, idx) => {
              const nameLabel = `${subjectDisplayName(s.name, lang)}${s.isOptional ? ` (${bi('4th', '৪র্থ', lang)})` : ''}`;
              const totalCell = s.absent
                ? <span style={{ color: 'var(--bad)' }}>{tr('Absent', lang)}</span>
                : num(s.marks, lang);
              const gradeStyle = {
                ...bdC,
                color: s.letter === 'F' ? 'var(--bad)' : undefined,
              };

              if (s.papers && s.papers.length >= 2) {
                const rowSpan = s.papers.length;
                return s.papers.map((paper, pIdx) => (
                  <tr key={`${idx}-${paper.paperName}`}>
                    <td style={bd}>{subjectDisplayName(paper.paperName, lang)}</td>
                    {showFull && <td style={bdC}>{num(paper.fullMarks, lang)}</td>}
                    {showHigh && <td style={bdC}>{num(paper.highest, lang)}</td>}
                    {labels.length > 0 && (
                      paper.hasParts ? (
                        labels.map((l) => (
                          <td key={l} style={bdC}>{num(paper.parts?.[l], lang)}</td>
                        ))
                      ) : (
                        <td colSpan={labels.length} style={bdC}>{num(paper.marks, lang)}</td>
                      )
                    )}
                    {pIdx === 0 && (
                      <>
                        <td rowSpan={rowSpan} style={bdC}>
                          {!labels.length && s.paperMarks && s.paperMarks.length > 1 && (
                            <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                              {s.paperMarks.map((m) => (m === null ? '—' : fmtNum(m, lang))).join(' + ')}
                            </div>
                          )}
                          <div>{totalCell}</div>
                        </td>
                        <td rowSpan={rowSpan} style={gradeStyle}>{s.letter}</td>
                      </>
                    )}
                  </tr>
                ));
              }

              return (
                <tr key={idx}>
                  <td style={bd}>{nameLabel}</td>
                  {showFull && <td style={bdC}>{num(s.fullMarks, lang)}</td>}
                  {showHigh && <td style={bdC}>{num(s.highest, lang)}</td>}
                  {labels.map((l) => (
                    <td key={l} style={bdC}>{num(s.parts?.[l], lang)}</td>
                  ))}
                  <td style={bdC}>
                    {s.paperMarks && s.paperMarks.length > 1 && (
                      <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                        {s.paperMarks.map((m) => (m === null ? '—' : fmtNum(m, lang))).join(' + ')}
                      </div>
                    )}
                    <div>{totalCell}</div>
                  </td>
                  <td style={gradeStyle}>{s.letter}</td>
                </tr>
              );
            })}
            {subjects.length === 0 && (
              <tr>
                <td colSpan={3 + (showFull ? 1 : 0) + (showHigh ? 1 : 0) + labels.length} style={{ ...bdC, color: 'var(--muted)' }}>
                  {bi('No subject marks recorded yet.', 'এখনো কোনো বিষয়ের নম্বর এন্ট্রি করা হয়নি।', lang)}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}

      <table className="pr-sum" style={{
        width: '100%', marginTop: 12, borderCollapse: 'collapse', fontSize: 13, fontWeight: 700,
      }}>
        <thead>
          <tr>
            <th style={bd}>{tr('Exam', lang)}</th>
            <th style={bdC}>{tr('Total Marks', lang)}</th>
            <th style={bdC}>{tr('GPA', lang)}</th>
            <th style={bdC}>{tr('Grade', lang)}</th>
            <th style={bdC}>{tr('Position', lang)}</th>
            <th style={bdC}>{tr('Result', lang)}</th>
            {summary.attendancePercent !== undefined && summary.attendancePercent !== null && (
              <th style={bdC}>{tr('Attendance', lang)}</th>
            )}
          </tr>
        </thead>
        <tbody>
          {earlier && (
            <tr>
              <td style={bd}>{earlierLabel}</td>
              <td style={bdC}>
                {earlier.total !== null
                  ? (earlier.fullMarks
                    ? `${fmtNum(earlier.total, lang)} / ${fmtNum(earlier.fullMarks, lang)}`
                    : fmtNum(earlier.total, lang))
                  : '—'}
              </td>
              <td style={bdC}>{gpaText(earlier.gpa)}</td>
              <td style={{ ...bdC, color: earlier.letter === 'F' ? 'var(--bad)' : undefined }}>
                {earlier.letter}
              </td>
              <td style={bdC}>{earlierPosText}</td>
              <td style={{
                ...bdC,
                color: earlierFailed
                  ? 'var(--bad)'
                  : earlierPassed ? 'var(--accent)' : undefined,
              }}>
                {earlierResultText}
              </td>
              {summary.attendancePercent !== undefined && summary.attendancePercent !== null && (
                <td style={bdC}>—</td>
              )}
            </tr>
          )}
          <tr>
            <td style={bd}>{displayExamLabel}</td>
            <td style={bdC}>
              {summary.total !== null
                ? (summary.fullMarks
                  ? `${fmtNum(summary.total, lang)} / ${fmtNum(summary.fullMarks, lang)}`
                  : fmtNum(summary.total, lang))
                : '—'}
            </td>
            <td style={bdC}>{gpaText(summary.gpa)}</td>
            <td style={{ ...bdC, color: summary.letter === 'F' ? 'var(--bad)' : undefined }}>
              {summary.letter}
            </td>
            <td style={bdC}>{posText}</td>
            <td style={{
              ...bdC,
              color: isFailed ? 'var(--bad)' : isPassed ? 'var(--accent)' : undefined,
            }}>
              {resultText}
            </td>
            {summary.attendancePercent !== undefined && summary.attendancePercent !== null && (
              <td style={bdC}>{fmtNum(summary.attendancePercent, lang)}%</td>
            )}
          </tr>
        </tbody>
      </table>

      {summary.attendanceMarked !== undefined && summary.attendanceMarked !== null && summary.attendanceMarked > 0 && (
        <table className="pr-att" style={{
          width: '100%', marginTop: 8, borderCollapse: 'collapse', fontSize: 12.5, fontWeight: 700,
        }}>
          <thead>
            <tr>
              <th style={bdC}>{tr('Total Days', lang)}</th>
              <th style={bdC}>{tr('Present', lang)}</th>
              <th style={bdC}>{tr('Presence %', lang)}</th>
              <th style={bdC}>{tr('Absent', lang)}</th>
              <th style={bdC}>{tr('Absence %', lang)}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={bdC}>{fmtNum(summary.attendanceMarked, lang)}</td>
              <td style={{ ...bdC, color: '#0a730a' }}>{fmtNum(summary.attendancePresent ?? 0, lang)}</td>
              <td style={{ ...bdC, color: '#0a730a' }}>
                {summary.attendancePercent !== undefined && summary.attendancePercent !== null
                  ? `${fmtNum(summary.attendancePercent, lang)}%`
                  : '—'}
              </td>
              <td style={{ ...bdC, color: (summary.attendanceAbsent ?? 0) > 0 ? '#c00000' : undefined }}>
                {fmtNum(summary.attendanceAbsent ?? 0, lang)}
              </td>
              <td style={{ ...bdC, color: (summary.attendanceAbsent ?? 0) > 0 ? '#c00000' : undefined }}>
                {summary.attendanceAbsentPercent !== undefined && summary.attendanceAbsentPercent !== null
                  ? `${fmtNum(summary.attendanceAbsentPercent, lang)}%`
                  : '—'}
              </td>
            </tr>
          </tbody>
        </table>
      )}

      {earlier && (
        <div className="pr-foot" style={{
          display: 'flex', justifyContent: 'space-between', gap: 12,
          marginTop: 10, fontSize: 13, fontWeight: 700, flexWrap: 'wrap',
        }}>
          <span>
            GPA {gpaText(earlier.gpa)} &rarr; {gpaText(summary.gpa)}
            {gpaChange !== null && (
              <strong style={{
                marginLeft: 6,
                color: gpaChange > 0 ? '#0a730a' : gpaChange < 0 ? '#c00000' : '#666',
              }}>
                {signed(gpaChange, 2)}
              </strong>
            )}
          </span>
        </div>
      )}

      {incomplete && (
        <p className="pr-foot" style={{ color: 'var(--muted)', marginBottom: 0, marginTop: 10, fontSize: 12.5 }}>
          {bi(
            'Not every mark for this exam has been entered yet, so the total and the grade are not final.',
            'এই পরীক্ষার সব বিষয়ের নম্বর এখনো এন্ট্রি হয়নি, তাই মোট নম্বর ও গ্রেড চূড়ান্ত নয়।',
            lang,
          )}
        </p>
      )}
      {failed.length > 0 && (
        <p className="pr-foot" style={{ color: 'var(--bad)', marginBottom: 0, marginTop: 8, fontSize: 12.5 }}>
          {bi('Did not pass:', 'অকৃতকার্য বিষয়:', lang)} {failed.map((f) => subjectDisplayName(f, lang)).join(', ')}
        </p>
      )}

      <div className="pr-sign" style={{
        display: 'flex', justifyContent: 'space-between', marginTop: 32, fontSize: 13, fontWeight: 700,
      }}>
        {[
          tr('Guardian', lang),
          tr('Class Teacher', lang),
          bi('Head Teacher', 'প্রধান শিক্ষক', lang),
        ].map((who) => (
          <div key={who} style={{
            borderTop: '1px solid #000', paddingTop: 4, width: 180, textAlign: 'center',
          }}>
            {who}
          </div>
        ))}
      </div>
    </div>
  );
}
