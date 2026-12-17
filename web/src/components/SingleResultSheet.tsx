import { shortPart } from '../data/progress';
import { gpaText } from '../data/grading';
import type { PublicSubject } from '../data/publicsite';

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
  };
  incomplete: boolean;
  failed: string[];
};

const bd = { border: '1px solid #000', padding: '4px 6px' } as const;
const bdC = { ...bd, textAlign: 'center' } as const;
const num = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : String(n);

/**
 * Single-exam student result sheet laid out in full Progress Report detail:
 * letterhead, bordered student info box, subject/paper/component breakdown with
 * class highest marks, summary table, and signature line.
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
}: SingleResultSheetProps) {
  const showFull = subjects.some((s) => s.fullMarks !== undefined);
  const showHigh = subjects.some(
    (s) =>
      (s.highest !== undefined && s.highest !== null) ||
      (s.papers ?? []).some((p) => p.highest !== undefined && p.highest !== null),
  );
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

  const posText = summary.position !== null
    ? (summary.outOf && summary.outOf > 0 ? `${summary.position} of ${summary.outOf}` : String(summary.position))
    : '—';

  const resultText = summary.resultLabel
    ?? (incomplete ? '—' : failed.length ? 'Failed' : 'Passed');

  const bioRows: [string, string | number | undefined, string, string | number | undefined][] = [
    ['Name', student.fullName, 'Roll', student.rollNo],
    ['Class', student.classLabel, showGroup ? 'Group' : 'Reg No', showGroup ? student.groupName : (showReg ? student.regNo : '—')],
  ];
  if (showGroup && (showReg || showFather)) {
    bioRows.push(['Reg No', student.regNo, 'Father', student.fatherName]);
  } else if (!showGroup && showFather) {
    bioRows.push(['Father', student.fatherName, '', '']);
  }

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
          {title}
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{examLabel}</div>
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

      <table className="pr-subj" style={{
        width: '100%', marginTop: 10, borderCollapse: 'collapse', fontSize: 12.5, fontWeight: 700,
      }}>
        <thead>
          <tr>
            <th style={bd}>Subject</th>
            {showFull && <th style={bdC}>Full</th>}
            {showHigh && <th style={bdC} title="Highest marks in section">High</th>}
            {partLabels.map((l) => (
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
                  {partLabels.length > 0 && (
                    paper.hasParts ? (
                      partLabels.map((l) => (
                        <td key={l} style={bdC}>{num(paper.parts?.[l])}</td>
                      ))
                    ) : (
                      <td colSpan={partLabels.length} style={bdC}>{num(paper.marks)}</td>
                    )
                  )}
                  {pIdx === 0 && (
                    <>
                      <td rowSpan={rowSpan} style={bdC}>
                        {!partLabels.length && s.paperMarks && s.paperMarks.length > 1 && (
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
                {partLabels.map((l) => (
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
              <td colSpan={3 + (showFull ? 1 : 0) + (showHigh ? 1 : 0) + partLabels.length} style={{ ...bdC, color: 'var(--muted)' }}>
                No subject marks recorded yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>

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
