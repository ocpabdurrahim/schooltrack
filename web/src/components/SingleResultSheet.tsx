import { Fragment } from 'react';
import { shortPart, signed } from '../data/progress';
import { gpaText } from '../data/grading';
import type { PublicPaper, PublicResult, PublicSubject } from '../data/publicsite';

export type SingleResultSheetProps = {
  schoolName?: string;
  schoolAddress?: string;
  schoolEiin?: string;
  headTeacher?: string;
  sessionLabel?: string;
  title: string;
  examLabel: string;
  student: {
    fullName: string;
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

const num = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : String(n);

const PART_ORDER = ['MCQ', 'CQ', 'PRACTICAL', 'WRITTEN'];
const partRank = (label: string): number => {
  const i = PART_ORDER.indexOf(label);
  return i === -1 ? PART_ORDER.length : i;
};

function mergeLabels(a: readonly string[], b: readonly string[]): string[] {
  const seen = new Set<string>([...a, ...b]);
  return [...seen].sort((x, y) => partRank(x) - partRank(y) || x.localeCompare(y));
}

function changeNode(n: number | null) {
  if (n === null) return <span style={{ color: 'var(--muted)' }}>—</span>;
  if (n > 0) return <span style={{ color: '#0a730a', fontWeight: 700 }}>&#9650; +{n}</span>;
  if (n < 0) return <span style={{ color: '#c00000', fontWeight: 700 }}>&#9660; {n}</span>;
  return <span style={{ color: '#666' }}>0</span>;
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
  schoolAddress,
  schoolEiin,
  headTeacher,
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

  const bioRows: [string, string | number | undefined, string, string | number | undefined][] = [
    ['Name', student.fullName, 'Roll', student.rollNo],
    ['Class', student.classLabel, showGroup ? 'Group' : 'Reg No', showGroup ? student.groupName : (showReg ? student.regNo : '—')],
  ];
  if (showGroup && (showReg || showFather)) {
    bioRows.push(['Reg No', student.regNo, 'Father', student.fatherName]);
  } else if (!showGroup && showFather) {
    bioRows.push(['Father', student.fatherName, '', '']);
  }

  const posText = summary.position !== null
    ? (summary.outOf && summary.outOf > 0 ? `${summary.position} of ${summary.outOf}` : String(summary.position))
    : '—';
  const resultText = summary.resultLabel
    ?? (incomplete ? '—' : failed.length ? 'Failed' : 'Passed');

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

  const earlierLabel = earlier ? `${earlier.examName} ${earlier.examYear}` : '';
  const earlierPosText = earlier && earlier.position !== null
    ? (earlier.outOf > 0 ? `${earlier.position} of ${earlier.outOf}` : String(earlier.position))
    : '—';
  const earlierResultText = earlier
    ? (earlier.resultLabel ?? (earlier.incomplete ? '—' : earlier.failed.length ? 'Failed' : 'Passed'))
    : '—';
  const gpaChange = earlier && earlier.gpa !== null && summary.gpa !== null && !earlier.incomplete && !incomplete
    ? summary.gpa - earlier.gpa
    : null;

  const sideSpan = (showHigh ? 1 : 0) + labels.length + 2;

  return (
    <div className="print-sheet prog-box">
      <div className="pr-head" style={{
        textAlign: 'center', borderBottom: '1px solid #000', paddingBottom: 8,
      }}>
        <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>
          {schoolName || 'School'}
        </div>
        {(schoolAddress || schoolEiin) && (
          <div style={{ fontSize: 12.5, marginTop: 2 }}>
            {[schoolAddress, schoolEiin ? `EIIN: ${schoolEiin}` : ''].filter(Boolean).join(' · ')}
          </div>
        )}
        {sessionLabel && (
          <div style={{ fontSize: 12.5, marginTop: 2 }}>Session: {sessionLabel}</div>
        )}
        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: 1, marginTop: 6 }}>
          {earlier ? 'PROGRESS REPORT' : title}
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
          {earlier ? `${earlierLabel} vs ${examLabel}` : examLabel}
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
              <th rowSpan={2} style={bd}>Subject</th>
              {showFull && <th rowSpan={2} style={bdC}>Full</th>}
              <th colSpan={sideSpan} style={bdExamR}>{earlierLabel}</th>
              <th colSpan={sideSpan} style={bdExamL}>{examLabel}</th>
              <th rowSpan={2} style={bdC}>Change</th>
            </tr>
            <tr>
              {[0, 1].map((side) => (
                <Fragment key={side}>
                  {showHigh && (
                    <th style={side === 1 ? bdExamL : bdC} title="Highest marks in section">High</th>
                  )}
                  {labels.map((l, i) => (
                    <th
                      key={`${side}-${l}`}
                      style={!showHigh && i === 0 && side === 1 ? bdExamL : bdC}
                    >
                      {shortPart(l)}
                    </th>
                  ))}
                  <th style={!showHigh && labels.length === 0 && side === 1 ? bdExamL : bdC}>Total</th>
                  <th style={side === 0 ? bdExamR : bdC}>Grade</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {pairedSubjects.map(({ key, before, after }) => {
              const rep = after ?? before!;
              const nameLabel = `${rep.name}${rep.isOptional ? ' (4th)' : ''}`;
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
                if (sub.absent) return <span style={{ color: 'var(--bad)' }}>Absent</span>;
                return (
                  <>
                    {!labels.length && sub.paperMarks && sub.paperMarks.length > 1 && (
                      <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                        {sub.paperMarks.map((m) => (m === null ? '—' : m)).join(' + ')}
                      </div>
                    )}
                    <div>{num(tot)}</div>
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
                      <td style={bd}>{pName}</td>
                      {showFull && <td style={bdC}>{num(full)}</td>}

                      {showHigh && <td style={bdC}>{num(pb?.highest)}</td>}
                      {labels.length > 0 && (
                        pb?.hasParts ? (
                          labels.map((l) => <td key={`b-${l}`} style={bdC}>{num(pb.parts?.[l])}</td>)
                        ) : (
                          <td colSpan={labels.length} style={bdC}>{num(pb?.marks)}</td>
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

                      {showHigh && <td style={bdExamL}>{num(pa?.highest)}</td>}
                      {labels.length > 0 && (
                        pa?.hasParts ? (
                          labels.map((l, i) => (
                            <td key={`a-${l}`} style={!showHigh && i === 0 ? bdExamL : bdC}>
                              {num(pa.parts?.[l])}
                            </td>
                          ))
                        ) : (
                          <td colSpan={labels.length} style={!showHigh ? bdExamL : bdC}>
                            {num(pa?.marks)}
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
                          <td rowSpan={rowSpan} style={bdC}>{changeNode(diffVal)}</td>
                        </>
                      )}
                    </tr>
                  );
                });
              }

              return (
                <tr key={key}>
                  <td style={bd}>{nameLabel}</td>
                  {showFull && <td style={bdC}>{num(after?.fullMarks ?? before?.fullMarks)}</td>}

                  {showHigh && <td style={bdC}>{num(before?.highest)}</td>}
                  {labels.map((l) => (
                    <td key={`b-${l}`} style={bdC}>{num(before?.parts?.[l])}</td>
                  ))}
                  <td style={bdC}>{renderSideTotal(before, bTot)}</td>
                  <td style={{ ...bdExamR, color: before?.letter === 'F' ? 'var(--bad)' : undefined }}>
                    {before?.letter || '—'}
                  </td>

                  {showHigh && <td style={bdExamL}>{num(after?.highest)}</td>}
                  {labels.map((l, i) => (
                    <td key={`a-${l}`} style={!showHigh && i === 0 ? bdExamL : bdC}>
                      {num(after?.parts?.[l])}
                    </td>
                  ))}
                  <td style={!showHigh && labels.length === 0 ? bdExamL : bdC}>
                    {renderSideTotal(after, aTot)}
                  </td>
                  <td style={{ ...bdC, color: after?.letter === 'F' ? 'var(--bad)' : undefined }}>
                    {after?.letter || '—'}
                  </td>
                  <td style={bdC}>{changeNode(diffVal)}</td>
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
              <th style={bd}>Subject</th>
              {showFull && <th style={bdC}>Full</th>}
              {showHigh && <th style={bdC} title="Highest marks in section">High</th>}
              {labels.map((l) => (
                <th key={l} style={bdC}>{shortPart(l)}</th>
              ))}
              <th style={bdC}>Total</th>
              <th style={bdC}>Grade</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((s, idx) => {
              const nameLabel = `${s.name}${s.isOptional ? ' (4th)' : ''}`;
              const totalCell = s.absent
                ? <span style={{ color: 'var(--bad)' }}>Absent</span>
                : num(s.marks);
              const gradeStyle = {
                ...bdC,
                color: s.letter === 'F' ? 'var(--bad)' : undefined,
              };

              if (s.papers && s.papers.length >= 2) {
                const rowSpan = s.papers.length;
                return s.papers.map((paper, pIdx) => (
                  <tr key={`${idx}-${paper.paperName}`}>
                    <td style={bd}>{paper.paperName}</td>
                    {showFull && <td style={bdC}>{paper.fullMarks}</td>}
                    {showHigh && <td style={bdC}>{num(paper.highest)}</td>}
                    {labels.length > 0 && (
                      paper.hasParts ? (
                        labels.map((l) => (
                          <td key={l} style={bdC}>{num(paper.parts?.[l])}</td>
                        ))
                      ) : (
                        <td colSpan={labels.length} style={bdC}>{num(paper.marks)}</td>
                      )
                    )}
                    {pIdx === 0 && (
                      <>
                        <td rowSpan={rowSpan} style={bdC}>
                          {!labels.length && s.paperMarks && s.paperMarks.length > 1 && (
                            <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                              {s.paperMarks.map((m) => (m === null ? '—' : m)).join(' + ')}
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
                  {showFull && <td style={bdC}>{num(s.fullMarks)}</td>}
                  {showHigh && <td style={bdC}>{num(s.highest)}</td>}
                  {labels.map((l) => (
                    <td key={l} style={bdC}>{num(s.parts?.[l])}</td>
                  ))}
                  <td style={bdC}>
                    {s.paperMarks && s.paperMarks.length > 1 && (
                      <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                        {s.paperMarks.map((m) => (m === null ? '—' : m)).join(' + ')}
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
                  No subject marks recorded yet.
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
            <th style={bd}>Exam</th>
            <th style={bdC}>Total Marks</th>
            <th style={bdC}>GPA</th>
            <th style={bdC}>Grade</th>
            <th style={bdC}>Position</th>
            <th style={bdC}>Result</th>
            {summary.attendancePercent !== undefined && summary.attendancePercent !== null && (
              <th style={bdC}>Attendance</th>
            )}
          </tr>
        </thead>
        <tbody>
          {earlier && (
            <tr>
              <td style={bd}>{earlierLabel}</td>
              <td style={bdC}>
                {earlier.total !== null
                  ? (earlier.fullMarks ? `${earlier.total} / ${earlier.fullMarks}` : earlier.total)
                  : '—'}
              </td>
              <td style={bdC}>{gpaText(earlier.gpa)}</td>
              <td style={{ ...bdC, color: earlier.letter === 'F' ? 'var(--bad)' : undefined }}>
                {earlier.letter}
              </td>
              <td style={bdC}>{earlierPosText}</td>
              <td style={{
                ...bdC,
                color: earlierResultText === 'Failed'
                  ? 'var(--bad)'
                  : earlierResultText === 'Passed' ? 'var(--accent)' : undefined,
              }}>
                {earlierResultText}
              </td>
              {summary.attendancePercent !== undefined && summary.attendancePercent !== null && (
                <td style={bdC}>—</td>
              )}
            </tr>
          )}
          <tr>
            <td style={bd}>{examLabel}</td>
            <td style={bdC}>
              {summary.total !== null
                ? (summary.fullMarks ? `${summary.total} / ${summary.fullMarks}` : summary.total)
                : '—'}
            </td>
            <td style={bdC}>{gpaText(summary.gpa)}</td>
            <td style={{ ...bdC, color: summary.letter === 'F' ? 'var(--bad)' : undefined }}>
              {summary.letter}
            </td>
            <td style={bdC}>{posText}</td>
            <td style={{
              ...bdC,
              color: resultText === 'Failed' ? 'var(--bad)' : resultText === 'Passed' ? 'var(--accent)' : undefined,
            }}>
              {resultText}
            </td>
            {summary.attendancePercent !== undefined && summary.attendancePercent !== null && (
              <td style={bdC}>{summary.attendancePercent}%</td>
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
              <th style={bdC}>Total Marked Days</th>
              <th style={bdC}>Total Present</th>
              <th style={bdC}>Presence %</th>
              <th style={bdC}>Total Absent</th>
              <th style={bdC}>Absence %</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={bdC}>{summary.attendanceMarked}</td>
              <td style={{ ...bdC, color: '#0a730a' }}>{summary.attendancePresent ?? 0}</td>
              <td style={{ ...bdC, color: '#0a730a' }}>
                {summary.attendancePercent !== undefined && summary.attendancePercent !== null
                  ? `${summary.attendancePercent}%`
                  : '—'}
              </td>
              <td style={{ ...bdC, color: (summary.attendanceAbsent ?? 0) > 0 ? '#c00000' : undefined }}>
                {summary.attendanceAbsent ?? 0}
              </td>
              <td style={{ ...bdC, color: (summary.attendanceAbsent ?? 0) > 0 ? '#c00000' : undefined }}>
                {summary.attendanceAbsentPercent !== undefined && summary.attendanceAbsentPercent !== null
                  ? `${summary.attendanceAbsentPercent}%`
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
          Not every mark for this exam has been entered yet, so the total and the grade are not final.
        </p>
      )}
      {failed.length > 0 && (
        <p className="pr-foot" style={{ color: 'var(--bad)', marginBottom: 0, marginTop: 8, fontSize: 12.5 }}>
          Did not pass: {failed.join(', ')}
        </p>
      )}

      <div className="pr-sign" style={{
        display: 'flex', justifyContent: 'space-between', marginTop: 32, fontSize: 13, fontWeight: 700,
      }}>
        {['Guardian', 'Class Teacher', headTeacher || 'Head Teacher'].map((who) => (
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
