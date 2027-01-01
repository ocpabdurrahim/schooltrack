import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { formatClassLabel } from '../data/attendance';
import SingleResultSheet from '../components/SingleResultSheet';
import { type ClassRow, type SchoolSettings, getSettings, listAllClasses } from '../data/admin';
import {
  type Exam,
  type StudentResult,
  type Subject,
  getExam,
  listSubjects,
  marksForExam,
  marksForStudent,
  sheetFor,
} from '../data/exams';
import { normalGroup } from '../data/groups';
import { highestByPaper, highestBySubject } from '../data/progress';
import { buildPublicResult } from '../data/publicsite';
import { studentAsSat } from '../data/session';
import { type Sitting, satAs, sittingName } from '../data/sitting';
import {
  type AttendanceSummary,
  type StudentDetail,
  attendanceFor,
  getStudent,
  startOfYear,
} from '../data/people';

/**
 * One student's progress report, laid out to be printed — the equivalent of
 * APEX page 43.
 *
 * Attendance is on it because a report card without it tells half the story,
 * and this app owns both. The position comes from the whole section, so the
 * section's marks are read even though only one student is shown.
 */
export default function ReportCard() {
  const { examId = '', studentId = '' } = useParams();
  const { access } = useAuth();

  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [exam, setExam] = useState<Exam | null>(null);
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [resultRow, setResultRow] = useState<StudentResult | null>(null);
  const [highest, setHighest] = useState<Record<string, number>>({});
  const [highestPapers, setHighestPapers] = useState<Record<string, number>>({});
  const [position, setPosition] = useState<number | null>(null);
  const [outOf, setOutOf] = useState(0);
  const [attendance, setAttendance] = useState<AttendanceSummary | null>(null);
  const [sat, setSat] = useState<Sitting | null>(null);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading');

  const mine = access.kind !== 'guardian' || access.studentIds.includes(studentId);

  useEffect(() => {
    if (!mine) { setState('forbidden'); return; }
    (async () => {
      try {
        const [s, e, subjects, settings] = await Promise.all([
          getStudent(studentId),
          getExam(examId),
          listSubjects() as Promise<Subject[]>,
          getSettings(),
        ]);
        if (!s || !e) { setState('error'); return; }
        setStudent(s); setExam(e); setSchool(settings);

        // A parent must not read a result that is still being entered.
        if (access.kind === 'guardian' && !e.published) { setState('forbidden'); return; }

        const [marks, allClasses] = await Promise.all([
          marksForStudent(s.studentId),
          listAllClasses().catch(() => [] as ClassRow[]),
        ]);
        setClasses(allClasses);
        // Where this exam was SAT, from its own marks — not where the student
        // is now. Evaluate subjects and rank under that historical class.
        const examMarks = marks.filter((m) => m.examId === examId);
        const where = satAs(examMarks);
        setSat(where);
        const sitter = studentAsSat(s, examMarks, allClasses);
        const own = sheetFor([sitter], subjects, marks, examId)[0];
        setResultRow(own);

        const cohortMarks = await marksForExam(examId, where?.classId ?? s.classId);
        const ids = [...new Set(cohortMarks.map((m) => m.studentId))];
        const classmatesRaw = (await Promise.all(ids.map((id) => getStudent(id))))
          .filter(Boolean) as StudentDetail[];
        const classmates = classmatesRaw.map((cm) =>
          studentAsSat(cm, cohortMarks.filter((m) => m.studentId === cm.studentId), allClasses),
        );

        if (classmates.length > 0) {
          try {
            const sheet = sheetFor(classmates, subjects, cohortMarks, examId);
            setHighest(highestBySubject(sheet));
            setHighestPapers(highestByPaper(sheet));
            const ranked = sheet.length;
            setPosition(ranked > 1
              ? sheet.find((r) => r.student.studentId === s.studentId)?.position ?? null
              : null);
            setOutOf(ranked);
          } catch { /* no position on this copy */ }
        }

        setAttendance(
          await attendanceFor(studentId, `${e.examYear || startOfYear().slice(0, 4)}-01-01`).catch(() => null),
        );
        setState('ready');
      } catch {
        setState('error');
      }
    })();
  }, [examId, studentId, mine]);

  if (state === 'loading') return <div className="wrap"><div className="card">Loading…</div></div>;
  if (state === 'forbidden') return (
    <div className="wrap"><div className="card">
      <h1>Not available</h1>
      <p style={{ margin: 0 }}>
        This report is either not yours or not published yet. <Link to="/">Back</Link>
      </p>
    </div></div>
  );
  if (state === 'error' || !student || !exam || !resultRow) return (
    <div className="wrap"><div className="card"><div className="err">
      Could not build this report.
    </div></div></div>
  );

  const slip = buildPublicResult(exam, { ...resultRow, position }, outOf, highest, highestPapers);
  const classLabel = sittingName(sat, classes, formatClassLabel(student.className, student.section)) || '—';

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>Progress report</h1>
        <h2>
          {student.fullName} · {exam.examName} {exam.examYear}
          {' · '}<Link to={`/students/${student.studentId}`}>student page</Link>
        </h2>
        <button onClick={() => window.print()}>Print</button>
        {!exam.published && (
          <p style={{ color: 'var(--bad)', fontSize: 14, marginBottom: 0 }}>
            This exam is not published yet — parents cannot see this report.
          </p>
        )}
      </div>

      <div className="card print-page">
        <SingleResultSheet
          schoolName={school?.instituteName}
          schoolNameBn={school?.instituteNameBn}
          schoolAddress={school?.address}
          schoolAddressBn={school?.addressBn}
          schoolEiin={school?.eiin}
          headTeacher={school?.headTeacher}
          sessionLabel={school?.sessionLabel}
          title="PROGRESS REPORT"
          examLabel={`${exam.examName} ${exam.examYear}`}
          student={{
            fullName: student.fullName,
            fullNameBn: student.fullNameBn,
            rollNo: sat?.rollNo ?? student.rollNo,
            classLabel,
            groupName: normalGroup(student.groupName),
            regNo: student.regNo,
            fatherName: student.fatherName,
          }}
          partLabels={slip.partLabels ?? []}
          subjects={slip.subjects}
          summary={{
            total: slip.total,
            fullMarks: slip.fullMarks,
            gpa: slip.gpa,
            letter: slip.letter,
            position: slip.position,
            outOf: slip.outOf,
            resultLabel: slip.resultLabel,
            attendancePercent: attendance && attendance.marked > 0 ? attendance.percent : null,
            attendanceMarked: attendance && attendance.marked > 0 ? attendance.marked : null,
            attendancePresent: attendance && attendance.marked > 0 ? attendance.present : null,
            attendanceAbsent: attendance && attendance.marked > 0 ? attendance.absent : null,
            attendanceAbsentPercent: attendance && attendance.marked > 0 ? attendance.absentPercent : null,
          }}
          incomplete={slip.incomplete}
          failed={slip.failed}
        />
      </div>
    </div>
  );
}
