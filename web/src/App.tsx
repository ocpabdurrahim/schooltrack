import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Nav from './components/Nav';
import OfflineBanner from './components/OfflineBanner';
import UpdateBar from './components/UpdateBar';
import { useAuth } from './auth';
import AdmitCards from './pages/AdmitCards';
import Archive from './pages/Archive';
import Attendance from './pages/Attendance';
import AttendanceMonthly from './pages/AttendanceMonthly';
import Certificate from './pages/Certificate';
import Certificates from './pages/Certificates';
import Classes from './pages/Classes';
import Collect from './pages/Collect';
import Dues from './pages/Dues';
import Exams from './pages/Exams';
import Expenses from './pages/Expenses';
import FeeSetup from './pages/FeeSetup';
import GetApp from './pages/GetApp';
import Holidays from './pages/Holidays';
import Home from './pages/Home';
import IdCards from './pages/IdCards';
import StaffCards from './pages/StaffCards';
import IncomeExpense from './pages/IncomeExpense';
import Login from './pages/Login';
import Noticeboard from './pages/Noticeboard';
import Notices from './pages/Notices';
import LowAttendance from './pages/LowAttendance';
import MarkEntry from './pages/MarkEntry';
import MarkForms from './pages/MarkForms';
import MarkSheets from './pages/MarkSheets';
import ProgressReport from './pages/ProgressReport';
import PublicHome from './pages/PublicHome';
import PublicResult from './pages/PublicResult';
import Promote from './pages/Promote';
import ScanMarks from './pages/ScanMarks';
import QuickMarks from './pages/QuickMarks';
import PaySalary from './pages/PaySalary';
import Payslip from './pages/Payslip';
import Receipt from './pages/Receipt';
import Receipts from './pages/Receipts';
import ReportCard from './pages/ReportCard';
import ResetSchool from './pages/ResetSchool';
import NewSession from './pages/NewSession';
import Backup from './pages/Backup';
import CategoryCollection from './pages/CategoryCollection';
import StudentFeeReport from './pages/StudentFeeReport';
import Results from './pages/Results';
import Routine from './pages/Routine';
import SalaryRegister from './pages/SalaryRegister';
import SalaryStructure from './pages/SalaryStructure';
import Scan from './pages/Scan';
import SeatPlan from './pages/SeatPlan';
import Courses from './pages/Courses';
import ClassRoutine from './pages/ClassRoutine';
import Profile from './pages/Profile';
import Subjects from './pages/Subjects';
import Setup from './pages/Setup';
import Staff from './pages/Staff';
import Student from './pages/Student';
import StudentEdit from './pages/StudentEdit';
import StudentAttendance from './pages/StudentAttendance';
import StudentFees from './pages/StudentFees';
import StudentResults from './pages/StudentResults';
import Students from './pages/Students';
import StudentsBatch from './pages/StudentsBatch';
import StudentsBulk from './pages/StudentsBulk';
import Signups from './pages/Signups';
import Users from './pages/Users';
import { isAdminRole } from './data/roles';

export default function App() {
  const { access } = useAuth();
  const { pathname } = useLocation();

  // The public noticeboard sits OUTSIDE the sign-in gate, and before the
  // "Checking your access" wait: its whole point is a student with no
  // account at all, and making them watch an auth check resolve before a
  // notice appears would be a strange way to treat the one page that never
  // needs one. A signed-in head sees exactly the same thing, which is what
  // makes "See it as the public sees it" worth clicking.
  if (pathname === '/p' || pathname.startsWith('/p/')) {
    return (
      <Routes>
        <Route path="/p" element={<PublicHome />} />
        <Route path="/p/result" element={<PublicResult />} />
        <Route path="*" element={<Navigate to="/p" replace />} />
      </Routes>
    );
  }

  if (access.kind === 'loading') {
    return <div className="wrap"><div className="card">Checking your access…</div></div>;
  }
  if (access.kind === 'signedOut') {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        {/* Reachable signed OUT on purpose: whoever is being told to install
            the app has no account yet. */}
        <Route path="/app" element={<GetApp />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const staffOnly = (el: JSX.Element) =>
    access.kind === 'staff' ? el : <Navigate to="/" replace />;

  const adminOnly = (el: JSX.Element) =>
    access.kind === 'staff' && isAdminRole(access.role) ? el : <Navigate to="/" replace />;

  // Student records are the office's work school-wide; a CLASS_TEACHER may
  // add and edit students of their own assigned class only (enforced both
  // here by section filter and in firestore.rules).
  const recordsOnly = (el: JSX.Element) =>
    access.kind === 'staff' && (isAdminRole(access.role) || access.role === 'OFFICE')
      ? el
      : <Navigate to="/" replace />;

  const classOrRecordsOnly = (el: JSX.Element) =>
    access.kind === 'staff'
      && (isAdminRole(access.role) || access.role === 'OFFICE' || access.role === 'CLASS_TEACHER')
      ? el
      : <Navigate to="/" replace />;

  // Fees belong to the head and the accounts user, matching the rules: a
  // teacher cannot read a payment at all, so showing them the screen would
  // only produce a refusal.
  const moneyOnly = (el: JSX.Element) =>
    access.kind === 'staff' && (isAdminRole(access.role) || access.role === 'ACCOUNTS')
      ? el
      : <Navigate to="/" replace />;

  const feeCollectOnly = (el: JSX.Element) =>
    access.kind === 'staff'
      && (isAdminRole(access.role) || access.role === 'ACCOUNTS' || access.role === 'CLASS_TEACHER')
      ? el
      : <Navigate to="/" replace />;

  return (
    <>
      <Nav />
      {/* Above everything, because a page running last week's code is the one
          thing the screen cannot otherwise tell you. */}
      <UpdateBar />
      <OfflineBanner />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/profile" element={staffOnly(<Profile />)} />
        <Route path="/app" element={<GetApp />} />
        <Route path="/students" element={staffOnly(<Students />)} />
        <Route path="/students/new" element={classOrRecordsOnly(<StudentEdit />)} />
        <Route path="/students/batch" element={classOrRecordsOnly(<StudentsBatch />)} />
        <Route path="/students/bulk" element={recordsOnly(<StudentsBulk />)} />
        {/* "Update from a list" was removed. Without this the old address
            falls through to /students/:studentId and says "No student with
            id update", which reads as a fault rather than as a page that
            is gone. */}
        <Route path="/students/update" element={<Navigate to="/students" replace />} />
        <Route path="/students/:studentId/edit" element={classOrRecordsOnly(<StudentEdit />)} />
        {/* guardians reach these for their own children; the page and the
            rules both check that it is theirs */}
        <Route path="/students/:studentId" element={<Student />} />
        <Route path="/students/:studentId/attendance" element={<StudentAttendance />} />
        <Route path="/students/:studentId/results" element={<StudentResults />} />
        <Route path="/students/:studentId/fees" element={<StudentFees />} />
        <Route path="/subjects" element={staffOnly(<Subjects />)} />
        <Route
          path="/routine"
          element={
            access.kind === 'staff' || access.kind === 'guardian'
              ? <ClassRoutine />
              : <Navigate to="/" replace />
          }
        />
        <Route path="/attendance" element={staffOnly(<Attendance />)} />
        <Route path="/attendance/monthly" element={staffOnly(<AttendanceMonthly />)} />
        <Route path="/attendance/low" element={staffOnly(<LowAttendance />)} />
        {/* the holiday calendar and the weekend decide every percentage, so
            only the head may change them */}
        <Route path="/attendance/holidays" element={adminOnly(<Holidays />)} />
        <Route path="/scan" element={staffOnly(<Scan />)} />
        <Route path="/fees/collect" element={feeCollectOnly(<Collect />)} />
        <Route path="/fees/receipts" element={feeCollectOnly(<Receipts />)} />
        <Route path="/fees/receipts/:receiptNo" element={feeCollectOnly(<Receipt />)} />
        <Route path="/fees/dues" element={feeCollectOnly(<Dues />)} />
        <Route path="/fees/category-report" element={moneyOnly(<CategoryCollection />)} />
        <Route path="/fees/student-report" element={moneyOnly(<StudentFeeReport />)} />
        <Route path="/fees/setup" element={adminOnly(<FeeSetup />)} />
        <Route path="/exams" element={adminOnly(<Exams />)} />
        <Route path="/exams/routine" element={adminOnly(<Routine />)} />
        <Route path="/exams/admit-cards" element={recordsOnly(<AdmitCards />)} />
        {/* the plan is read by whoever is invigilating, not only the office */}
        <Route path="/exams/seat-plan" element={staffOnly(<SeatPlan />)} />
        <Route path="/certificates" element={recordsOnly(<Certificates />)} />
        <Route path="/certificates/:serialNo" element={recordsOnly(<Certificate />)} />
        <Route path="/id-cards" element={recordsOnly(<IdCards />)} />
        <Route path="/staff/id-cards" element={recordsOnly(<StaffCards />)} />
        <Route path="/expenses" element={moneyOnly(<Expenses />)} />
        <Route path="/reports/income-expense" element={moneyOnly(<IncomeExpense />)} />
        <Route path="/payroll" element={adminOnly(<SalaryStructure />)} />
        <Route path="/payroll/pay" element={adminOnly(<PaySalary />)} />
        <Route path="/payroll/register" element={adminOnly(<SalaryRegister />)} />
        <Route path="/payroll/payslip/:paymentId" element={adminOnly(<Payslip />)} />
        <Route path="/marks" element={staffOnly(<MarkEntry />)} />
        <Route path="/marks/quick" element={staffOnly(<QuickMarks />)} />
        <Route path="/marks/scan" element={staffOnly(<ScanMarks />)} />
        <Route path="/promote" element={adminOnly(<Promote />)} />
        {/* Before /results, and more specific than it: the router takes
            the first match, and /results would otherwise swallow this. */}
        <Route path="/results/progress" element={staffOnly(<ProgressReport />)} />
        <Route path="/results" element={staffOnly(<Results />)} />
        <Route path="/archive" element={staffOnly(<Archive initialTab="students" />)} />
        <Route path="/archive/students" element={staffOnly(<Archive initialTab="students" />)} />
        <Route path="/archive/results" element={staffOnly(<Archive initialTab="results" />)} />
        <Route path="/archive/attendance" element={staffOnly(<Archive initialTab="attendance" />)} />
        <Route path="/archive/fees" element={moneyOnly(<Archive initialTab="fees" />)} />
        <Route path="/marks/sheets" element={staffOnly(<MarkSheets />)} />
        <Route path="/marks/form" element={staffOnly(<MarkForms />)} />
        {/* a guardian may open their own child's published report */}
        <Route path="/report/:examId/:studentId" element={<ReportCard />} />
        <Route path="/classes" element={adminOnly(<Classes />)} />
        <Route path="/staff" element={adminOnly(<Staff />)} />
        <Route path="/users" element={adminOnly(<Users />)} />
        <Route path="/courses" element={adminOnly(<Courses />)} />
        {/* recordsOnly, not adminOnly: ADMIN and OFFICE, the same pair the
            rules let read courseSignups. The office does the ringing. */}
        <Route path="/signups" element={recordsOnly(<Signups />)} />
        <Route path="/noticeboard" element={adminOnly(<Noticeboard />)} />
        <Route path="/setup/notices" element={adminOnly(<Notices />)} />
        <Route path="/setup" element={adminOnly(<Setup />)} />
        <Route path="/setup/new-session" element={adminOnly(<NewSession />)} />
        <Route path="/setup/reset" element={adminOnly(<ResetSchool />)} />
        <Route path="/setup/backup" element={adminOnly(<Backup />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}




