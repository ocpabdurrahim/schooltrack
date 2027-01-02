import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'bn';

const STORAGE_KEY = 'schooltrack.lang';
const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

let currentLang: Lang = (() => {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'bn' || saved === 'en') return saved;
    }
  } catch {
    // ignore storage failures
  }
  return 'en';
})();

const listeners = new Set<() => void>();

function applyDocLang(lang: Lang) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
}

applyDocLang(currentLang);

export function getLang(): Lang {
  return currentLang;
}

export function setLang(next: Lang): void {
  if (next !== 'en' && next !== 'bn') return;
  if (currentLang === next) return;
  currentLang = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, next);
    }
  } catch {
    // ignore storage failures
  }
  applyDocLang(next);
  for (const fn of listeners) fn();
}

export function subscribeLang(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, () => 'en');
}

/** Converts Bangla numerals (০-৯) to ASCII digits (0-9). */
export function normalizeBanglaDigits(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 0x09e6 && code <= 0x09ef) {
      out += String(code - 0x09e6);
    } else {
      out += raw[i];
    }
  }
  return out;
}

/** Converts ASCII digits (0-9) to Bangla numerals (০-৯). */
export function toBanglaDigits(value: string | number): string {
  const s = String(value);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      out += BANGLA_DIGITS[code - 48];
    } else {
      out += s[i];
    }
  }
  return out;
}

/** Formats marks, rolls, counts, totals, or fee amounts respecting [lang]. */
export function fmtNum(
  value: number | string | null | undefined,
  lang: Lang = currentLang,
  fallback = '—',
): string {
  if (value === null || value === undefined || value === '') return fallback;
  const str = String(value);
  return lang === 'bn' ? toBanglaDigits(str) : normalizeBanglaDigits(str);
}

/** Formats a numeric mark for display in [lang]; returns '—' when empty. */
export function fmtMark(
  value: number | string | null | undefined,
  lang: Lang = currentLang,
  fallback = '—',
): string {
  return fmtNum(value, lang, fallback);
}

/** Formats an existing mark for pre-filling an editable input field. */
export function fmtMarkInput(
  value: number | null | undefined,
  lang: Lang = currentLang,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return lang === 'bn' ? toBanglaDigits(String(value)) : String(value);
}

// ---------------------------------------------------------------------------
// Built-in Bangladeshi Curriculum Subject Dictionary (English -> Bangla)

const SUBJECT_BN_EXACT: Record<string, string> = {
  bangla: 'বাংলা',
  bengali: 'বাংলা',
  'bangla 1st': 'বাংলা ১ম পত্র',
  'bangla 1st paper': 'বাংলা ১ম পত্র',
  'bangla first paper': 'বাংলা ১ম পত্র',
  'bangla 2nd': 'বাংলা ২য় পত্র',
  'bangla 2nd paper': 'বাংলা ২য় পত্র',
  'bangla second paper': 'বাংলা ২য় পত্র',
  english: 'ইংরেজি',
  'english 1st': 'ইংরেজি ১ম পত্র',
  'english 1st paper': 'ইংরেজি ১ম পত্র',
  'english first paper': 'ইংরেজি ১ম পত্র',
  'english 2nd': 'ইংরেজি ২য় পত্র',
  'english 2nd paper': 'ইংরেজি ২য় পত্র',
  'english second paper': 'ইংরেজি ২য় পত্র',
  mathematics: 'গণিত',
  math: 'গণিত',
  'general mathematics': 'সাধারণ গণিত',
  'higher mathematics': 'উচ্চতর গণিত',
  'higher maths': 'উচ্চতর গণিত',
  'higher math': 'উচ্চতর গণিত',
  'h.math': 'উচ্চতর গণিত',
  science: 'বিজ্ঞান',
  'general science': 'সাধারণ বিজ্ঞান',
  'bangladesh and global studies': 'বাংলাদেশ ও বিশ্বপরিচয়',
  'bangladesh & global studies': 'বাংলাদেশ ও বিশ্বপরিচয়',
  bgs: 'বাংলাদেশ ও বিশ্বপরিচয়',
  'social science': 'সমাজবিজ্ঞান',
  'history and social science': 'ইতিহাস ও সামাজিক বিজ্ঞান',
  'history of bangladesh and world civilization': 'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা',
  history: 'ইতিহাস',
  'geography and environment': 'ভূগোল ও পরিবেশ',
  geography: 'ভূগোল',
  'civics and citizenship': 'পৌরনীতি ও নাগরিকতা',
  civics: 'পৌরনীতি',
  economics: 'অর্থনীতি',
  ict: 'তথ্য ও যোগাযোগ প্রযুক্তি',
  'information and communication technology': 'তথ্য ও যোগাযোগ প্রযুক্তি',
  'digital technology': 'ডিজিটাল প্রযুক্তি',
  'islam and moral education': 'ইসলাম ও নৈতিক শিক্ষা',
  'islam & moral education': 'ইসলাম ও নৈতিক শিক্ষা',
  'islamic studies': 'ইসলাম শিক্ষা',
  islam: 'ইসলাম শিক্ষা',
  'hindu religion and moral education': 'হিন্দুধর্ম ও নৈতিক শিক্ষা',
  'hindu religion & moral education': 'হিন্দুধর্ম ও নৈতিক শিক্ষা',
  'hindu studies': 'হিন্দুধর্ম শিক্ষা',
  hinduism: 'হিন্দুধর্ম শিক্ষা',
  hindu: 'হিন্দুধর্ম শিক্ষা',
  'christian religion and moral education': 'খ্রিষ্টধর্ম ও নৈতিক শিক্ষা',
  'buddhist religion and moral education': 'বৌদ্ধধর্ম ও নৈতিক শিক্ষা',
  physics: 'পদার্থবিজ্ঞান',
  chemistry: 'রসায়ন',
  biology: 'জীববিজ্ঞান',
  accounting: 'হিসাববিজ্ঞান',
  'finance and banking': 'ফিন্যান্স ও ব্যাংকিং',
  'finance & banking': 'ফিন্যান্স ও ব্যাংকিং',
  'business entrepreneurship': 'ব্যবসায় উদ্যোগ',
  'agriculture studies': 'কৃষি শিক্ষা',
  'agricultural studies': 'কৃষি শিক্ষা',
  agriculture: 'কৃষি শিক্ষা',
  agri: 'কৃষি শিক্ষা',
  'home science': 'গার্হস্থ্য বিজ্ঞান',
  'physical education': 'শারীরিক শিক্ষা',
  'physical education and health': 'শারীরিক শিক্ষা ও স্বাস্থ্য',
  wellbeing: 'স্বাস্থ্য সুরক্ষা',
  'health protection': 'স্বাস্থ্য সুরক্ষা',
  'arts and crafts': 'চারু ও কারুকলা',
  'art and culture': 'শিল্প ও সংস্কৃতি',
  'work and life oriented education': 'কর্ম ও জীবনমুখী শিক্ষা',
  'life and livelihood': 'জীবন ও জীবিকা',
  'career education': 'ক্যারিয়ার শিক্ষা',
};

/**
 * Best-effort Bangla subject name for an English subject title when the
 * stored record does not yet specify `subjectNameBn`.
 */
export function autoBanglaSubjectName(englishName: string): string {
  const clean = englishName.trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (SUBJECT_BN_EXACT[lower]) return SUBJECT_BN_EXACT[lower];

  // Handle combined component suffixes like "Bangla 1st Paper MCQ"
  const partMatch = clean.match(/^(.*?)\s+(CQ|MCQ|PRACTICAL|WRITTEN)$/i);
  if (partMatch) {
    const baseBn = autoBanglaSubjectName(partMatch[1]);
    const partBn = trPart(partMatch[2], 'bn');
    return baseBn ? `${baseBn} ${partBn}` : `${partMatch[1]} ${partBn}`;
  }

  // Handle "<Base> 1st Paper" / "<Base> 2nd Paper"
  const paperMatch = clean.match(/^(.*?)\s+(1st|first|2nd|second)(?:\s+paper)?$/i);
  if (paperMatch) {
    const baseBn = SUBJECT_BN_EXACT[paperMatch[1].trim().toLowerCase()];
    if (baseBn) {
      const numBn = /1st|first/i.test(paperMatch[2]) ? '১ম পত্র' : '২য় পত্র';
      return `${baseBn} ${numBn}`;
    }
  }
  return '';
}

export function subjectDisplayName(
  subject: { subjectName: string; subjectNameBn?: string | null } | string,
  lang: Lang = currentLang,
): string {
  if (typeof subject === 'string') {
    if (lang === 'en') return subject;
    return autoBanglaSubjectName(subject) || subject;
  }
  if (lang === 'en') return subject.subjectName;
  const stored = subject.subjectNameBn?.trim();
  if (stored) return stored;
  return autoBanglaSubjectName(subject.subjectName) || subject.subjectName;
}

// ---------------------------------------------------------------------------
// Domain & UI Phrase Dictionary (English -> Bangla)

const PHRASES: Record<string, string> = {
  // Top bar & Navigation groups/items
  'Home': 'হোম',
  'Menu': 'মেনু',
  'Sign out': 'সাইন আউট',
  'Sign in': 'সাইন ইন',
  'Signing in…': 'সাইন ইন হচ্ছে…',
  'Students': 'শিক্ষার্থী',
  'Attendance': 'উপস্থিতি',
  'Exams': 'পরীক্ষা',
  'Results': 'ফলাফল',
  'Archive': 'আর্কাইভ',
  'Fees': 'ফি ও বেতন',
  'Finance': 'আয়-ব্যয়',
  'Setup': 'সেটআপ',
  'All students': 'সকল শিক্ষার্থী',
  'search by name, roll or class': 'নাম, রোল বা শ্রেণি অনুযায়ী খুঁজুন',
  'Add a student': 'নতুন শিক্ষার্থী',
  'Add many students': 'একসাথে অনেক শিক্ষার্থী',
  'a form like a spreadsheet, a row each': 'স্প্রেডশিটের মতো ফর্ম, প্রতি সারিতে একজন',
  'Edit multiple students': 'একাধিক শিক্ষার্থী সম্পাদনা',
  'ID cards': 'আইডি কার্ড',
  'Certificates': 'সনদপত্র',
  'testimonial, transfer, character': 'প্রশংসাপত্র, টিসি, চারিত্রিক সনদ',
  'Subjects': 'বিষয়সমূহ',
  'syllabus, codes, mark parts and teachers': 'পাঠ্যসূচি, কোড, নম্বর বিভাজন ও শিক্ষক',
  'Class routine': 'ক্লাস রুটিন',
  'weekly period timetable by section and teacher': 'শাখা ও শিক্ষকভিত্তিক সাপ্তাহিক রুটিন',
  "Today's register": 'আজকের হাজিরা',
  'Scan ID cards': 'আইডি কার্ড স্ক্যান',
  'at the gate': 'গেটে স্ক্যান',
  'Monthly sheet': 'মাসিক হাজিরা শিট',
  'Low attendance': 'কম উপস্থিতি',
  'Holidays': 'ছুটির দিন',
  'the calendar every percentage counts from': 'ছুটির তালিকা যার ভিত্তিতে উপস্থিতির হার গণনা হয়',
  'the stored records in a form, with the columns you pick': 'সংরক্ষিত তথ্য ফর্ম আকারে, আপনার পছন্দের কলামসহ',
  'printed sheet, with the QR code': 'কিউআর কোডসহ প্রিন্টযোগ্য শিট',
  'Enter marks': 'নম্বর এন্ট্রি',
  'one subject, whole section': 'এক বিষয়, সম্পূর্ণ শাখা',
  'Quick entry': 'দ্রুত নম্বর এন্ট্রি',
  'roll after roll, or one whole marksheet': 'রোল ধরে দ্রুত বা পুরো নম্বরপত্র',
  'Scan a mark sheet': 'নম্বরপত্র স্ক্যান',
  'photograph the filled-in paper form': 'পূরণকৃত কাগজের ছবি তুলুন',
  'Mark form': 'নম্বর ফর্ম',
  'the paper form, printed with the marks in it': 'নম্বরসহ প্রিন্টযোগ্য কাগজের ফর্ম',
  'Seat plan': 'আসন বিন্যাস',
  'Admit cards': 'প্রবেশপত্র',
  'Exam routine': 'পরীক্ষার রুটিন',
  'Exams and subjects': 'পরীক্ষা ও বিষয় সেটআপ',
  'the papers, their parts and pass marks': 'বিষয়, অংশ ও পাস নম্বর',
  'Result sheets': 'ফলাফল শিট',
  'tabulation, merit list, noticeboard': 'ট্যাবুলেশন, মেধাতালিকা, নোটিশবোর্ড',
  'Mark sheets': 'নম্বরপত্র',
  'one per student, detailed or brief': 'প্রতি শিক্ষার্থীর বিস্তারিত বা সংক্ষিপ্ত',
  'Progress report': 'প্রগতিপত্র',
  'two exams side by side, one per student': 'পাশাপাশি দুই পরীক্ষার তুলনা',
  'Move a class up': 'পরবর্তী শ্রেণিতে উত্তীর্ণ',
  "merit list becomes next year's roll numbers": 'মেধাক্রম অনুযায়ী পরবর্তী শ্রেণির রোল',
  'Students info': 'শিক্ষার্থীর তথ্য',
  'rosters, rolls and status for one session only': 'শুধু নির্ধারিত শিক্ষাবর্ষের তালিকা, রোল ও অবস্থা',
  'rosters, rolls and status for that session only': 'শুধু নির্ধারিত শিক্ষাবর্ষের তালিকা, রোল ও অবস্থা',
  'Results info': 'ফলাফলের তথ্য',
  'tabulation, merit list and result sheets for that session': 'উক্ত শিক্ষাবর্ষের ট্যাবুলেশন, মেধাতালিকা ও ফলাফল শিট',
  'Attendance info': 'উপস্থিতির তথ্য',
  'presence and absence for that session year': 'উক্ত শিক্ষাবর্ষের উপস্থিতি ও অনুপস্থিতি',
  'Fee info': 'ফি ও বেতনের তথ্য',
  'collection, categories, dues and receipts for that session': 'উক্ত শিক্ষাবর্ষের আদায়, খাত, বকেয়া ও রসিদ',
  'Collect a fee': 'ফি আদায়',
  'Receipts': 'রসিদসমূহ',
  "a day's collection": 'দৈনিক আদায়',
  'Dues': 'বকেয়া',
  'Category report': 'খাতভিত্তিক প্রতিবেদন',
  'collection breakdown by fee head': 'ফি খাত অনুযায়ী আদায়ের হিসাব',
  'Student report': 'শিক্ষার্থীভিত্তিক প্রতিবেদন',
  'collection and due per student': 'প্রতি শিক্ষার্থীর আদায় ও বকেয়া',
  'Fee setup': 'ফি সেটআপ',
  'heads and what each class pays': 'ফি খাত ও শ্রেণিভিত্তিক নির্ধারিত হার',
  'Expenses': 'ব্যয়',
  'Income and expense': 'আয় ও ব্যয়',
  'month by month': 'মাসভিত্তিক হিসাব',
  'Pay salary': 'বেতন প্রদান',
  'Salary register': 'বেতন রেজিস্টার',
  'Salary structure': 'বেতন কাঠামো',
  'scale, increments, deductions': 'স্কেল, ইনক্রিমেন্ট ও কর্তন',
  'Classes and sections': 'শ্রেণি ও শাখা',
  'Staff': 'শিক্ষক ও কর্মচারী',
  'Staff ID cards': 'শিক্ষক আইডি কার্ড',
  'Who can sign in': 'ব্যবহারকারী ও অ্যাক্সেস',
  'staff roles and guardians': 'শিক্ষক-কর্মচারী ও অভিভাবকের অ্যাক্সেস',
  'The public page': 'পাবলিক পেজ',
  'notices, events, routines and results, with no sign-in': 'সাইন-ইন ছাড়াই নোটিশ, রুটিন ও ফলাফল',
  'Courses': 'কোর্সসমূহ',
  'what the public page offers, and its batches': 'পাবলিক পেজের কোর্স ও ব্যাচসমূহ',
  'Course signups': 'কোর্স আবেদন',
  'people who asked for a place': 'যারা কোর্সে ভর্তির আবেদন করেছেন',
  'School setup': 'বিদ্যালয় সেটআপ',
  'name, session, weekend': 'নাম, শিক্ষাবর্ষ, সাপ্তাহিক ছুটি',
  'New session': 'নতুন শিক্ষাবর্ষ',
  'start next year, copy rates, move classes up': 'নতুন বছর শুরু, ফি হার কপি ও শ্রেণি উত্তীর্ণ',
  'Backup': 'ব্যাকআপ',
  'the whole school as one Excel file': 'সম্পূর্ণ বিদ্যালয়ের তথ্য একটি এক্সেল ফাইলে',

  // Roles & User status
  'Administrator': 'অ্যাডমিন',
  'Admin': 'অ্যাডমিন',
  'Class Teacher': 'শ্রেণি শিক্ষক',
  'Teacher': 'শিক্ষক',
  'Accounts': 'হিসাবরক্ষক',
  'Office': 'অফিস সহকারী',
  'Guardian': 'অভিভাবক',
  'My profile →': 'আমার প্রোফাইল →',
  'No access': 'অ্যাক্সেস নেই',

  // Common Actions & UI Labels
  'Back': 'ফিরে যান',
  'Save': 'সংরক্ষণ করুন',
  'Saving…': 'সংরক্ষণ হচ্ছে…',
  'Cancel': 'বাতিল',
  'Edit': 'সম্পাদনা',
  'edit': 'সম্পাদনা',
  'Remove': 'মুছুন',
  'remove': 'মুছুন',
  'Delete': 'মুছে ফেলুন',
  'Confirm': 'নিশ্চিত করুন',
  'confirm remove': 'নিশ্চিত মুছুন',
  'Print': 'প্রিন্ট',
  'Print / PDF': 'প্রিন্ট / পিডিএফ',
  'Clear': 'পরিষ্কার করুন',
  'Search': 'খুঁজুন',
  'Filter': 'ফিল্টার',
  'Reset': 'রিসেট',
  'Reload now': 'রিলোড করুন',
  'Not yet': 'এখন নয়',
  'Sync now': 'এখনই সিঙ্ক করুন',
  'Dismiss': 'বন্ধ করুন',
  'Loading…': 'লোড হচ্ছে…',
  'Actions': 'কার্যক্রম',
  'Status': 'অবস্থা',
  'Remarks': 'মন্তব্য',
  'Date': 'তারিখ',
  'Method': 'মাধ্যম',
  'Cash': 'ক্যাশ',
  'Total': 'মোট',
  'Summary': 'সারসংক্ষেপ',
  'No': 'না',
  'Yes': 'হ্যাঁ',
  'no': 'না',

  // Offline banner
  'Offline mode — changes save locally and sync automatically when online.':
    'অফলাইন মোড — তথ্য ফোনে সংরক্ষিত থাকবে এবং অনলাইনে এলে স্বয়ংক্রিয়ভাবে সার্ভারে যাবে।',
  'Offline mode — changes save locally':
    'অফলাইন মোড — পরিবর্তনসমূহ ফোনে সংরক্ষিত হচ্ছে',
  'Sync error': 'সিঙ্ক ত্রুটি',

  // Subjects Page
  'Curriculum, subject codes, mark distribution, and assigned teachers':
    'পাঠ্যসূচি, বিষয় কোড, নম্বর বণ্টন ও নির্ধারিত শিক্ষক',
  '+ Add subject': '+ নতুন বিষয় যোগ করুন',
  'Subject': 'বিষয়',
  'Bangla Name': 'বাংলা নাম',
  'Bangla': 'বাংলা',
  'Subject name': 'বিষয়ের নাম (ইংরেজি)',
  'Bangla name': 'বাংলা নাম',
  'Subject code': 'বিষয় কোড',
  'Code': 'কোড',
  'Classes': 'শ্রেণি',
  'Stream / Religion': 'বিভাগ / ধর্ম',
  'Marks': 'পূর্ণমান',
  'Full marks': 'পূর্ণমান',
  'Parts & Tag': 'অংশ ও ট্যাগ',
  'Teachers assigned': 'নির্ধারিত শিক্ষক',
  'All classes': 'সকল শ্রেণি',
  'All my classes': 'আমার সকল শ্রেণি',
  'All groups': 'সকল বিভাগ',
  'Class': 'শ্রেণি',
  'Section': 'শাখা',
  'Group': 'বিভাগ',
  'Session': 'শিক্ষাবর্ষ',
  'Search subject or code': 'বিষয় বা কোড লিখুন',
  '4th subject only': 'শুধু ৪র্থ বিষয়',
  '4th subject': '৪র্থ বিষয়',
  'Optional (4th subject)': 'ঐচ্ছিক (৪র্থ বিষয়)',
  'Single mark': 'একক নম্বর',
  'Not assigned yet': 'এখনো নির্ধারিত হয়নি',
  'subjects shown': 'প্রদর্শিত বিষয়',
  'compulsory': 'আবশ্যিক',
  '4th / optional': '৪র্থ / ঐচ্ছিক',
  'combined papers': 'যুক্ত পত্র',
  'Save subject': 'বিষয় সংরক্ষণ করুন',
  'Add subject': 'বিষয় যোগ করুন',
  'Add a new subject': 'নতুন বিষয় যোগ করুন',
  'Classes that sit it': 'যে শ্রেণিতে পড়ানো হয়',
  'Combined grade tag (optional)': 'যুক্ত গ্রেড ট্যাগ (ঐচ্ছিক)',
  'Loading subjects…': 'বিষয় তালিকা লোড হচ্ছে…',
  'No subjects match these filters.': 'ফিল্টারের সাথে কোনো বিষয় মেলেনি।',
  'A subject needs a name.': 'বিষয়ের নাম দিন।',

  // Student & People
  'Name': 'নাম',
  'Student': 'শিক্ষার্থী',
  'Student Name': 'শিক্ষার্থীর নাম',
  'Roll': 'রোল',
  'Roll No': 'রোল নং',
  'Reg No': 'রেজি. নং',
  'Father': 'পিতার নাম',
  "Father's Name": 'পিতার নাম',
  'Mother': 'মাতার নাম',
  "Mother's Name": 'মাতার নাম',
  'Gender': 'লিঙ্গ',
  'Religion': 'ধর্ম',
  'Category': 'ক্যাটাগরি',
  'Blood Group': 'রক্তের গ্রুপ',
  'Mobile': 'মোবাইল',
  'Male': 'ছাত্র',
  'Female': 'ছাত্রী',
  'Regular': 'নিয়মিত',
  'Scholarship': 'বৃত্তিপ্রাপ্ত',
  'Donor family': 'দাতা পরিবার',
  'Half fee': 'অর্ধবেতন',
  'Irregular': 'অনিয়মিত',
  'Left on TC': 'টিসি নিয়ে চলে গেছে',
  'Running': 'নিয়মিত',
  'Science': 'বিজ্ঞান',
  'Humanities': 'মানবিক',
  'Business Studies': 'ব্যবসায় শিক্ষা',
  'Islam': 'ইসলাম',
  'Hindu': 'হিন্দু',
  'Other': 'অন্যান্য',

  // Attendance
  'Present': 'উপস্থিত',
  'Absent': 'অনুপস্থিত',
  'Late': 'বিলম্বে',
  'Leave': 'ছুটি',
  'Total Days': 'মোট কার্যদিবস',
  'Presence %': 'উপস্থিতির হার',
  'Absence %': 'অনুপস্থিতির হার',

  // Marks & Results / Reports
  'Exam': 'পরীক্ষা',
  'Marks Entry': 'নম্বর এন্ট্রি',
  'Mark Entry': 'নম্বর এন্ট্রি',
  'Mark': 'নম্বর',
  'Save marks': 'নম্বর সংরক্ষণ করুন',
  'Saving marks…': 'নম্বর সংরক্ষণ হচ্ছে…',
  'Absent (F)': 'অনুপস্থিত (F)',
  'Marks entered': 'নম্বর প্রদত্ত',
  'Waiting': 'অপেক্ষমাণ',
  'Passed': 'উত্তীর্ণ',
  'Failed': 'অকৃতকার্য',
  'Highest': 'সর্বোচ্চ',
  'Highest Marks': 'সর্বোচ্চ নম্বর',
  'Average': 'গড়',
  'Pass rate': 'পাসের হার',
  'GPA': 'জিপিএ',
  'Grade': 'গ্রেড',
  'Letter': 'লেটার গ্রেড',
  'Letter Grade': 'লেটার গ্রেড',
  'Grade Point': 'গ্রেড পয়েন্ট',
  'GP': 'জিপি',
  'Position': 'মেধাক্রম',
  'Merit Position': 'মেধাস্থান',
  'Result': 'ফলাফল',
  'PASS': 'উত্তীর্ণ',
  'FAIL': 'অকৃতকার্য',
  'Total Marks': 'মোট নম্বর',
  'Grand Total': 'সর্বমোট',
  'Obtained': 'প্রাপ্ত নম্বর',
  'Obtained Marks': 'প্রাপ্ত নম্বর',
  'Pass Marks': 'পাস নম্বর',
  'Subjects Summary': 'বিষয়ভিত্তিক ফলাফল',
  'Subject Summary': 'বিষয়ভিত্তিক ফলাফল',
  'Tabulation Sheet': 'ট্যাবুলেশন শিট',
  'Merit List': 'মেধাতালিকা',
  'New Roll': 'নতুন রোল',
  'Progress Report': 'প্রগতিপত্র',
  'Report Card': 'ফলাফল কার্ড',
  'Academic Transcript': 'একাডেমিক ট্রান্সক্রিপ্ট',
  'Hide marks not entered': 'এন্ট্রি না করা নম্বর লুকান',
  'Hide absent students': 'অনুপস্থিত শিক্ষার্থী লুকান',
  'Published': 'প্রকাশিত',
  'Not Published': 'অপ্রকাশিত',
  'Change': 'পরিবর্তন',
  'Signature of Class Teacher': 'শ্রেণি শিক্ষকের স্বাক্ষর',
  'Signature of Head Teacher': 'প্রধান শিক্ষকের স্বাক্ষর',
  'Guardian Signature': 'অভিভাবকের স্বাক্ষর',

  // Fees & Receipts
  'Fee Receipt & 3-Part Challan': 'ফি রসিদ ও ৩-অংশের চালান',
  'PAID': 'পরিশোধিত',
  'UNPAID': 'অপরিশোধিত',
  'UNPAID CHALLAN': 'অপরিশোধিত চালান',
  'Discount': 'ছাড়',
  'Net Payable': 'প্রদেয়',
  'Billed Total': 'মোট বিল',
  'Gross Amount': 'মোট ধার্য',
  'Amount Paid': 'পরিশোধিত টাকা',
  'Due': 'বকেয়া',
  'Collected': 'আদায়কৃত',
  'Collect Payment': 'ফি আদায় করুন',
  'Issue Unpaid Challan': 'অপরিশোধিত চালান ইস্যু করুন',
  'Delete Receipt': 'রসিদ মুছুন',

  // Home / Public / Login
  'School': 'বিদ্যালয়',
  'Today': 'আজ',
  'Present Today': 'আজ উপস্থিত',
  'Public Noticeboard': 'পাবলিক নোটিশবোর্ড',
  'Check Exam Result': 'পরীক্ষার ফলাফল দেখুন',
  'Forgot your password?': 'পাসওয়ার্ড ভুলে গেছেন?',
  'Add': 'যোগ করুন',
  'Working…': 'কাজ চলছে…',
  'Searching…': 'খোঁজা হচ্ছে…',
  'bKash': 'বিকাশ',
  'Nagad': 'নগদ',
  'Bank': 'ব্যাংক',
  'Card': 'কার্ড',
  'Pending': 'অপেক্ষমাণ',
  'Not set': 'নির্ধারিত নয়',
  'Clear filter': 'ফিল্টার মুছুন',
  'Export CSV': 'সিএসভি ডাউনলোড',
  'Export Excel': 'এক্সেল ডাউনলোড',
  'Print A4 Report': 'A4 প্রতিবেদন প্রিন্ট',
  'Print / Save PDF': 'প্রিন্ট / পিডিএফ সংরক্ষণ',
  'Student-Wise Fee Collection Report': 'শিক্ষার্থীভিত্তিক ফি আদায়ের প্রতিবেদন',
  'Category-Wise Fee Collection Report': 'খাতভিত্তিক ফি আদায়ের প্রতিবেদন',
  'What is still owed for the session': 'এই শিক্ষাবর্ষের বকেয়া হিসাব',
  'What each class is charged, and how often': 'প্রতি শ্রেণির নির্ধারিত ফি ও মেয়াদ',
  'Collect a fee · Dues & Receipts': 'ফি আদায়, বকেয়া ও রসিদ',
  'Previous session': 'পূর্ববর্তী শিক্ষাবর্ষ',
  'Archive · Previous session': 'আর্কাইভ · পূর্ববর্তী শিক্ষাবর্ষ',
  'Result / Tabulation / Merit': 'ফলাফল / ট্যাবুলেশন / মেধাতালিকা',
  'Monthly attendance': 'মাসিক উপস্থিতি',
  'Category summary': 'খাতভিত্তিক সারসংক্ষেপ',
  'Fee summary': 'ফি সারসংক্ষেপ',
  'Collected Fees by Category': 'খাত অনুযায়ী আদায়কৃত ফি',
  'Annual / One-Time': 'বার্ষিক / এককালীন',
  'Per Absence Day': 'প্রতি অনুপস্থিতির দিন',
  Cheque: 'চেক',
  'Head Teacher': 'প্রধান শিক্ষক',
  'Repair and maintenance': 'মেরামত ও রক্ষণাবেক্ষণ',
  Basic: 'মূল বেতন',
  'House rent': 'বাড়ি ভাড়া',
  Medical: 'চিকিৎসা ভাতা',
  Transport: 'যাতায়াত ভাতা',
  'Other allowance': 'অন্যান্য ভাতা',
  'Provident fund': 'ভবিষ্য তহবিল',
  Tax: 'আয়কর',
  'Other deduction': 'অন্যান্য কর্তন',
  'Every month': 'প্রতি মাসে',
  'Once a session': 'শিক্ষাবর্ষে একবার',
  'Per exam / term': 'প্রতি পরীক্ষা / পর্বে',
  'Per absence day': 'প্রতি অনুপস্থিতির দিন',
  'Victory Day': 'বিজয় দিবস',
  'Independence Day': 'স্বাধীনতা দিবস',
  'International Mother Language Day': 'আন্তর্জাতিক মাতৃভাষা দিবস',
  'Eid Vacation': 'ঈদের ছুটি',
  'Eid-ul-Fitr': 'ঈদুল ফিতর',
  'Eid-ul-Adha': 'ঈদুল আজহা',
  'Durga Puja': 'দুর্গাপূজা',
  'Winter Vacation': 'শীতকালীন ছুটি',
  'Summer Vacation': 'গ্রীষ্মকালীন ছুটি',
  General: 'সাধারণ',
  Christian: 'খ্রিস্টান',
  Buddhist: 'বৌদ্ধ',
  'New roll': 'নতুন রোল',
  'Assistant Teacher': 'সহকারী শিক্ষক',
  'Senior Teacher': 'জ্যেষ্ঠ শিক্ষক',
  Retired: 'অবসরপ্রাপ্ত',
  Sci: 'বিজ্ঞান',
  Hum: 'মানবিক',
  Bus: 'ব্যবসায় শিক্ষা',
  'Shab-e-Meraj': 'শবে মেরাজ',
  'Shab-e-Barat': 'শবে বরাত',
  'Shab-e-Qadr': 'শবে কদর',
  'Saraswati Puja': 'সরস্বতী পূজা',
  'Maghi Purnima': 'মাঘী পূর্ণিমা',
  "Martyrs' Day and International Language Day": 'শহিদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস',
  "Martyrs' Day": 'শহিদ দিবস',
  'Feb 24 to Mar 13 (12 working days; includes Jumatul Bida, Shivaratri, and Shab-e-Qadr)': '২৪ ফেব্রুয়ারি থেকে ১৩ মার্চ (১২ কর্মদিবস; জুমাতুল বিদা, শিবরাত্রি ও শবে কদরসহ)',
  'Jumatul Bida': 'জুমাতুল বিদা',
  'Shivaratri': 'শিবরাত্রি',
  'Dol Jatra': 'দোলযাত্রা',
  'Easter Sunday': 'ইস্টার সানডে',
  'Baisabi Festival': 'বৈসাবি উৎসব',
  'Chaitra Sankranti': 'চৈত্র সংক্রান্তি',
  'Bengali New Year': 'বাংলা নববর্ষ',
  'Pahela Baishakh': 'পহেলা বৈশাখ',
  'May Day': 'মে দিবস',
  'Eid-ul-Azha & Summer Break': 'ঈদুল আজহা ও গ্রীষ্মকালীন ছুটি',
  'Eid-ul-Azha': 'ঈদুল আজহা',
  'Summer Break': 'গ্রীষ্মকালীন ছুটি',
  'Winter Break': 'শীতকালীন ছুটি',
  'Ashura': 'আশুরা',
  'Akhiri Chahar Shomba': 'আখেরি চাহার শোম্বা',
  'July Uprising Day': 'জুলাই গণঅভ্যুত্থান দিবস',
  'Eid-e-Miladunnabi': 'ঈদে মিলাদুন্নবী',
  'Janmashtami': 'জন্মাষ্টমী',
  'Fateha-e-Yazdaham': 'ফাতেহা-ই-ইয়াজদাহম',
  'Lakshmi Puja / Prabarana Purnima': 'লক্ষ্মী পূজা / প্রবারণা পূর্ণিমা',
  'Lakshmi Puja': 'লক্ষ্মী পূজা',
  'Prabarana Purnima': 'প্রবারণা পূর্ণিমা',
  'Shyama Puja': 'শ্যামা পূজা',
  'Kali Puja': 'কালী পূজা',
  'Revolution & Solidarity Day': 'বিপ্লব ও সংহতি দিবস',
  'Winter Break, Victory Day & Christmas': 'শীতকালীন ছুটি, বিজয় দিবস ও বড়দিন',
  'Christmas': 'বড়দিন',
  'Buddha Purnima': 'বুদ্ধ পূর্ণিমা',
  'Madhu Purnima': 'মধু পূর্ণিমা',
  'Mahalaya': 'মহালয়া',
  'Rath Yatra': 'রথযাত্রা',
  'Electricity Bill': 'বিদ্যুৎ বিল',
  'Water Bill': 'পানির বিল',
  'Gas Bill': 'গ্যাস বিল',
  'Internet & Telephone': 'ইন্টারনেট ও টেলিফোন',
  'Repairs & Maintenance': 'মেরামত ও রক্ষণাবেক্ষণ',
  'Furniture & Equipment': 'আসবাবপত্র ও সরঞ্জাম',
  'Stationery & Office Supplies': 'স্টেশনারি ও অফিস সরঞ্জাম',
  'Exam Materials & Printing': 'পরীক্ষার উপকরণ ও ছাপা',
  'Cleaning & Sanitation': 'পরিষ্কার-পরিচ্ছন্নতা ও স্যানিটেশন',
  'Sports & Cultural Programme': 'ক্রীড়া ও সাংস্কৃতিক অনুষ্ঠান',
  'Transport & Fuel': 'পরিবহন ও জ্বালানি',
  'Guest Entertainment': 'অতিথি আপ্যায়ন',
  'Other Expenses': 'অন্যান্য ব্যয়',
  'Electricity': 'বিদ্যুৎ',
  'Internet': 'ইন্টারনেট',
  'Furniture': 'আসবাবপত্র',
  'Stationery': 'স্টেশনারি',
  'Cleaning': 'পরিষ্কার-পরিচ্ছন্নতা',
  'Sports': 'ক্রীড়া',
  'Others': 'অন্যান্য',
  'Salary & Allowances': 'বেতন ও ভাতা',
  'Rent': 'ভাড়া',
  'Library': 'গ্রন্থাগার',
  'Laboratory': 'ল্যাবরেটরি',
  'Computer': 'কম্পিউটার',
  'Security': 'নিরাপত্তা',
  'Construction': 'নির্মাণ',
  'Prize': 'পুরস্কার',
  'Training': 'প্রশিক্ষণ',
  'Meeting': 'সভা',
  'Travel': 'ভ্রমণ',
  'Miscellaneous': 'বিবিধ',
  'Assistant Head Teacher': 'সহকারী প্রধান শিক্ষক',
  'Assistant Librarian': 'সহকারী গ্রন্থাগারিক',
  'Librarian': 'গ্রন্থাগারিক',
  'Office Assistant': 'অফিস সহকারী',
  'Peon': 'অফিস সহায়ক',
  'Night Guard': 'নৈশ প্রহরী',
  'Cleaner': 'পরিচ্ছন্নতাকর্মী',
  'President': 'সভাপতি',
  'Vice President': 'সহ-সভাপতি',
  'Member': 'সদস্য',
  'Secretary': 'সম্পাদক',
  'Guardian Member': 'অভিভাবক সদস্য',
  'Teacher Representative': 'শিক্ষক প্রতিনিধি',
  'Book Distribution Festival': 'বই বিতরণ উৎসব',
  'Annual Sports': 'বার্ষিক ক্রীড়া প্রতিযোগিতা',
  'Sports Day': 'ক্রীড়া দিবস',
  'Cultural Programme': 'সাংস্কৃতিক অনুষ্ঠান',
  'Prize Giving Ceremony': 'পুরস্কার বিতরণী অনুষ্ঠান',
  'Parents Meeting': 'অভিভাবক সভা',
  'Farewell': 'বিদায় অনুষ্ঠান',
  'Freshers Reception': 'নবীনবরণ',
  'Science Fair': 'বিজ্ঞান মেলা',
  'Half Yearly': 'অর্ধবার্ষিক পরীক্ষা',
  'Annual': 'বার্ষিক পরীক্ষা',
  'Manage notices': 'নোটিশ পরিচালনা',
  'notices and events on the public page': 'পাবলিক পেজে নোটিশ ও অনুষ্ঠান',
  'No name on this line.': 'এই সারিতে নাম নেই।',
  'Roll number must be 1 or greater.': 'রোল নম্বর ১ বা তার বেশি হতে হবে।',
  'No roll number on this line, and the other lines have one.': 'এই সারিতে রোল নম্বর নেই, অথচ অন্য সারিগুলোতে আছে।',
  'No roll number could be read for this row.': 'এই সারির রোল নম্বর পড়া যায়নি।',
  'There is nothing in the box.': 'বাক্সে কিছু নেই।',
  'None of those rolls are in this section.': 'ওই রোলগুলোর কোনোটিই এই শাখায় নেই।',
  'No class was chosen to move up.': 'উত্তীর্ণের জন্য কোনো শ্রেণি বেছে নেওয়া হয়নি।',
  'That class has no students on the roll.': 'ওই শ্রেণিতে কোনো শিক্ষার্থী নেই।',
  'There is no roll 0.': '০ নম্বর রোল হয় না।',
  'That is not a student card.': 'এটি শিক্ষার্থীর কার্ড নয়।',
  'Language': 'ভাষা',
  'Main': 'প্রধান মেনু',
  Settled: 'পরিশোধিত',
  Unpaid: 'অপরিশোধিত',
  Partial: 'আংশিক',
  Left: 'ত্যাগী',
};

const FEE_HEAD_BN: Record<string, string> = {
  tuition: 'বেতন (টিউশন ফি)',
  'monthly tuition': 'মাসিক বেতন',
  'tuition fee': 'বেতন (টিউশন ফি)',
  admission: 'ভর্তি ফি',
  'admission fee': 'ভর্তি ফি',
  registration: 'নিবন্ধন ফি',
  'registration fee': 'নিবন্ধন ফি',
  'receipt book': 'রসিদ বইয়ের মূল্য',
  'receipt book price': 'রসিদ বইয়ের মূল্য',
  'receipt book fee': 'রসিদ বইয়ের মূল্য',
  lab: 'ল্যাব ফি',
  'lab fee': 'ল্যাব ফি',
  'laboratory fee': 'ল্যাব ফি',
  exam: 'পরীক্ষার ফি',
  'exam fee': 'পরীক্ষার ফি',
  session: 'সেশন ফি',
  'session fee': 'সেশন ফি',
  fine: 'জরিমানা',
  'absence fine': 'অনুপস্থিতি জরিমানা',
  coaching: 'কোচিং ফি',
  scout: 'স্কাউট ফি',
  'red crescent': 'রেড ক্রিসেন্ট ফি',
  library: 'লাইব্রেরি ফি',
  sports: 'ক্রীড়া ফি',
  science: 'বিজ্ঞান ফি',
  'it fee': 'আইটি ফি',
  ict: 'আইসিটি ফি',
  'id card': 'আইডি কার্ড ফি',
  testimonial: 'প্রশংসাপত্র ফি',
  certificate: 'সনদপত্র ফি',
  development: 'উন্নয়ন ফি',
  magazine: 'ম্যাগাজিন ফি',
  electricity: 'বিদ্যুৎ ফি',
};

export function trFeeHead(name: string, lang: Lang = currentLang): string {
  if (lang === 'en') return name;
  const key = name.trim().toLowerCase();
  if (FEE_HEAD_BN[key]) return FEE_HEAD_BN[key];
  return tr(name, 'bn');
}

const WEEKDAY_BN: Record<string, string> = {
  SUN: 'রবি', MON: 'সোম', TUE: 'মঙ্গল', WED: 'বুধ', THU: 'বৃহঃ', FRI: 'শুক্র', SAT: 'শনি',
  SUNDAY: 'রবিবার', MONDAY: 'সোমবার', TUESDAY: 'মঙ্গলবার', WEDNESDAY: 'বুধবার',
  THURSDAY: 'বৃহস্পতিবার', FRIDAY: 'শুক্রবার', SATURDAY: 'শনিবার',
};

export function trDay(day: string, lang: Lang = currentLang): string {
  if (lang === 'en') return day;
  return WEEKDAY_BN[day.trim().toUpperCase()] ?? day;
}

export function fmtMoney(amount: number, lang: Lang = currentLang): string {
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return lang === 'bn' ? toBanglaDigits(formatted) : formatted;
}

const PARTS_BN: Record<string, string> = {
  CQ: 'সৃজনশীল',
  MCQ: 'বহুনির্বাচনি',
  PRACTICAL: 'ব্যবহারিক',
  WRITTEN: 'লিখিত',
};

export function trPart(partName: string, lang: Lang = currentLang): string {
  if (lang === 'en') return partName;
  const key = partName.trim().toUpperCase();
  if (PARTS_BN[key]) return PARTS_BN[key];
  // Combined unit: e.g. "Bangla 1st Paper MCQ"
  const m = partName.trim().match(/^(.*?)\s+(CQ|MCQ|PRACTICAL|WRITTEN)$/i);
  if (m) {
    const subjBn = autoBanglaSubjectName(m[1]) || m[1];
    const pBn = PARTS_BN[m[2].toUpperCase()] || m[2];
    return `${subjBn} (${pBn})`;
  }
  return partName;
}

const ORDINAL_BN: Record<string, string> = {
  '1': '১ম', '2': '২য়', '3': '৩য়', '4': '৪র্থ', '5': '৫ম',
  '6': '৬ষ্ঠ', '7': '৭ম', '8': '৮ম', '9': '৯ম', '10': '১০ম',
  '11': '১১শ', '12': '১২শ',
};

export function trClassName(className: string, lang: Lang = currentLang): string {
  if (lang === 'en') return className;
  const trimmed = className.trim();
  const m = trimmed.match(/^(?:Class|Grade)\s+(\d+)(.*)$/i);
  if (m) {
    const ord = ORDINAL_BN[m[1]] ?? toBanglaDigits(m[1]);
    const rest = m[2]?.trim() ? ` (${tr(m[2].trim(), 'bn')})` : '';
    return `${ord} শ্রেণি${rest}`;
  }
  return tr(trimmed, 'bn');
}

const MONTHS_BN: Record<string, string> = {
  january: 'জানুয়ারি', february: 'ফেব্রুয়ারি', march: 'মার্চ', april: 'এপ্রিল',
  may: 'মে', june: 'জুন', july: 'জুলাই', august: 'আগস্ট',
  september: 'সেপ্টেম্বর', october: 'অক্টোবর', november: 'নভেম্বর', december: 'ডিসেম্বর',
  jan: 'জানু', feb: 'ফেব্রু', mar: 'মার্চ', apr: 'এপ্রি', jun: 'জুন',
  jul: 'জুলাই', aug: 'আগ', sep: 'সেপ্টে', oct: 'অক্টো', nov: 'নভে', dec: 'ডিসে',
};

export function trExamName(examName: string, lang: Lang = currentLang): string {
  if (lang === 'en') return examName;
  return examName
    .replace(/Half[-\s]*Year(ly)?(\s*(Exam|Examination))?/gi, 'অর্ধবার্ষিক পরীক্ষা')
    .replace(/Annual(\s*(Exam|Examination))?/gi, 'বার্ষিক পরীক্ষা')
    .replace(/Mid[-\s]*Term(\s*(Exam|Examination))?/gi, 'মধ্যবর্তী পরীক্ষা')
    .replace(/Quarterly(\s*(Exam|Examination))?/gi, 'ত্রৈমাসিক পরীক্ষা')
    .replace(/Semester(\s*(Exam|Examination))?/gi, 'সেমিস্টার পরীক্ষা')
    .replace(/Class\s*Test/gi, 'শ্রেণি পরীক্ষা')
    .replace(/Monthly(\s*(Exam|Examination|Test))?/gi, 'মাসিক পরীক্ষা')
    .replace(/Pre[-\s]*Test(\s*Exam)?/gi, 'প্রাক-নির্বাচনী পরীক্ষা')
    .replace(/Test\s*Exam/gi, 'নির্বাচনী পরীক্ষা')
    .replace(/Model\s*Test/gi, 'মডেল টেস্ট')
    .replace(/First\s*Terminal(\s*Exam)?/gi, '১ম সাময়িক পরীক্ষা')
    .replace(/Second\s*Terminal(\s*Exam)?/gi, '২য় সাময়িক পরীক্ষা')
    .replace(/Final(\s*(Exam|Examination))?/gi, 'চূড়ান্ত পরীক্ষা')
    .replace(/\b(\d{4})\b/g, (y) => toBanglaDigits(y));
}

// Oracle period prefixes (JAN-2027, SESSION-2027, ABS-2027-01-05), mirroring
// PERIOD_PREFIX_BN in the Android Collect screen so both clients agree.
const PERIOD_PREFIX_BN: Record<string, string> = {
  JAN: 'জানু', FEB: 'ফেব্রু', MAR: 'মার্চ', APR: 'এপ্রিল',
  MAY: 'মে', JUN: 'জুন', JUL: 'জুলাই', AUG: 'আগস্ট',
  SEP: 'সেপ্টে', OCT: 'অক্টো', NOV: 'নভে', DEC: 'ডিসে',
  SESSION: 'সেশন', EXTRA: 'অতিরিক্ত', ABSENCE: 'অনুপস্থিতি', ABS: 'অনু.',
};

export function trPeriodLabel(label: string, lang: Lang = currentLang): string {
  if (lang === 'en') return label;
  const trimmed = label.trim();
  const month = MONTHS_BN[trimmed.toLowerCase()];
  if (month) return month;
  const dash = trimmed.indexOf('-');
  if (dash > 0) {
    const prefixBn = PERIOD_PREFIX_BN[trimmed.slice(0, dash).toUpperCase()];
    if (prefixBn) return `${prefixBn}-${toBanglaDigits(trimmed.slice(dash + 1))}`;
  }
  return toBanglaDigits(trExamName(label, 'bn'));
}

/**
 * Translates UI strings using the bilingual dictionary and smart patterns.
 * Leaves English grade letters and explicit numeric formatting rules intact.
 */
export function tr(en: string, lang: Lang = currentLang): string {
  if (lang === 'en') return en;
  const exact = PHRASES[en];
  if (exact) return exact;

  // Month name lookup
  const monthBn = MONTHS_BN[en.trim().toLowerCase()];
  if (monthBn) return monthBn;

  // Parameterized dynamic messages
  let m: RegExpMatchArray | null;
  if ((m = en.match(/^(.+?)\s+(\d{4})$/)) && PHRASES[m[1]]) {
    return `${PHRASES[m[1]]} ${toBanglaDigits(m[2])}`;
  }
  if ((m = en.match(/^SESSION-(.+)$/i))) {
    return `সেশন-${toBanglaDigits(m[1])}`;
  }
  if ((m = en.match(/^Monthly\s*\((\d+)x\/year\)$/i))) {
    return `মাসিক (বছরে ${toBanglaDigits(m[1])} বার)`;
  }
  if ((m = en.match(/^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})$/i))) {
    return `${MONTHS_BN[m[1].toLowerCase()]} ${toBanglaDigits(m[2])}`;
  }
  if ((m = en.match(/^Per Term\s*\((\d+)x\/year\)$/i))) {
    return `প্রতি পর্বে (বছরে ${toBanglaDigits(m[1])} বার)`;
  }
  if ((m = en.match(/^Session\s+(.+)$/))) {
    return `শিক্ষাবর্ষ ${toBanglaDigits(m[1])}`;
  }
  if ((m = en.match(/^Showing Session\s+(.+)\s+data only$/))) {
    return `শুধু শিক্ষাবর্ষ ${toBanglaDigits(m[1])}-এর তথ্য`;
  }
  if ((m = en.match(/^Session\s+(\S+)\s+·\s+(.+)$/))) {
    return `শিক্ষাবর্ষ ${toBanglaDigits(m[1])} · ${tr(m[2], 'bn')}`;
  }
  if ((m = en.match(/^"(.+)" is not a roll number$/))) return `"${toBanglaDigits(m[1])}" রোল নম্বর নয়`;
  if ((m = en.match(/^"(.+)" is not a date I can read$/))) return `"${m[1]}" তারিখ হিসেবে পড়া যাচ্ছে না`;
  if ((m = en.match(/^"(.+)" is not M or F$/))) return `"${m[1]}" M বা F নয়`;
  if ((m = en.match(/^"(.+)" is not Running, Irregular, Pending or Left on TC$/))) return `"${m[1]}" Running, Irregular, Pending বা Left on TC নয়`;
  if ((m = en.match(/^(.+) cannot be left empty$/))) return `${m[1]} খালি রাখা যাবে না`;
  if ((m = en.match(/^Roll (\d+) would belong to (.+)\.$/))) return `${toBanglaDigits(m[1])} নম্বর রোল ${m[2]}-এর হয়ে যাবে।`;
  if ((m = en.match(/^(.+): (.+)\.$/))) return `${m[1]}: ${tr(m[2], 'bn')}।`;
  if ((m = en.match(/^Collection on\s+(.+)$/))) {
    return `${toBanglaDigits(m[1])} তারিখের আদায়`;
  }
  if ((m = en.match(/^Collection from\s+(.+)\s+to\s+(.+)$/))) {
    return `${toBanglaDigits(m[1])} থেকে ${toBanglaDigits(m[2])} পর্যন্ত আদায়`;
  }
  if ((m = en.match(/^Below\s+(.+)%\s+in\s+(.+)$/))) {
    return `${toBanglaDigits(m[2])} মাসে ${toBanglaDigits(m[1])}% এর নিচে`;
  }
  if ((m = en.match(/^(\d+)\s+receipt\(s\)$/))) {
    return `${toBanglaDigits(m[1])}টি রসিদ`;
  }
  if ((m = en.match(/^(\d+)\s+student\(s\)$/))) {
    return `${toBanglaDigits(m[1])} জন শিক্ষার্থী`;
  }
  if ((m = en.match(/^Max\s+(.+)$/))) {
    return `সর্বোচ্চ ${toBanglaDigits(m[1])}`;
  }
  if ((m = en.match(/^Enter a valid mark \((.+)\)$/))) {
    return `সঠিক নম্বর লিখুন (${toBanglaDigits(m[1])})`;
  }
  if (en === 'Mark cannot be negative') {
    return 'নম্বর ঋণাত্মক হতে পারবে না';
  }
  if ((m = en.match(/^Saved\s+(.+)\.$/))) {
    return `${m[1]} সংরক্ষিত হয়েছে।`;
  }
  if ((m = en.match(/^Added\s+(.+)\.$/))) {
    return `${m[1]} যোগ করা হয়েছে।`;
  }
  if ((m = en.match(/^Removed\s+(.+)\.$/))) {
    return `${m[1]} মুছে ফেলা হয়েছে।`;
  }
  if ((m = en.match(/^Edit\s+(.+)$/))) {
    return `${m[1]} সম্পাদনা`;
  }
  if ((m = en.match(/^(\d+)\s+subject\(s\)$/))) {
    return `${toBanglaDigits(m[1])}টি বিষয়`;
  }
  if ((m = en.match(/^(\d+)\s+compulsory$/))) {
    return `${toBanglaDigits(m[1])}টি আবশ্যিক`;
  }
  if ((m = en.match(/^(\d+)\s+4th$/))) {
    return `${toBanglaDigits(m[1])}টি ৪র্থ বিষয়`;
  }
  return en;
}

/** Explicit pair helper for inline bilingual text: `bi('Hello', 'হ্যালো', lang)`. */
export function bi(en: string, bn: string, lang: Lang = currentLang): string {
  return lang === 'bn' ? bn : en;
}

export const MATKHOLA_NAME_BN = 'মঠখোলা বহুমুখী উচ্চ বিদ্যালয়';
export const MATKHOLA_ADDRESS_BN = 'মঠখোলা, পাকুন্দিয়া, কিশোরগঞ্জ';

/**
 * Resolves the school's display name for [lang], preferring an explicit Bangla
 * setting (`instituteNameBn`) and falling back cleanly to the school's Bangla
 * name when Matkhola is active.
 */
export function schoolNameFor(
  englishName?: string | null,
  explicitBn?: string | null,
  lang: Lang = currentLang,
): string {
  const en = (englishName ?? '').trim();
  if (lang === 'en') return en || 'School';
  const stored = (explicitBn ?? '').trim();
  if (stored) return stored;
  if (/matkhola|1941|ml\s*high\s*school/i.test(en)) return MATKHOLA_NAME_BN;
  return en || 'বিদ্যালয়';
}

/**
 * Resolves the school's address for [lang], preferring an explicit Bangla
 * address (`addressBn`) and falling back cleanly to Matkhola's Bangla address.
 */
export function schoolAddressFor(
  englishAddress?: string | null,
  explicitBn?: string | null,
  lang: Lang = currentLang,
): string {
  const en = (englishAddress ?? '').trim();
  if (lang === 'en') return en;
  const stored = (explicitBn ?? '').trim();
  if (stored) return stored;
  if (/matkhola|pakundia|kishoreganj/i.test(en)) return MATKHOLA_ADDRESS_BN;
  return en;
}

// ---------------------------------------------------------------------------
// English -> Bangla Student Name Transliteration

const NAME_TOKEN_BN: Record<string, string> = {
  md: 'মোঃ',
  mohammad: 'মোহাম্মদ',
  mohammed: 'মোহাম্মদ',
  muhammad: 'মুহাম্মদ',
  muhammed: 'মুহাম্মদ',
  mst: 'মোছাঃ',
  mosammat: 'মোসাম্মৎ',
  musammat: 'মোসাম্মৎ',
  sk: 'শেখ',
  sheikh: 'শেখ',
  shekh: 'শেখ',
  syed: 'সৈয়দ',
  saiyed: 'সৈয়দ',
  kazi: 'কাজী',
  qazi: 'কাজী',
  khandaker: 'খন্দকার',
  khandakar: 'খন্দকার',
  khondokar: 'খন্দকার',
  hafez: 'হাফেজ',
  maulana: 'মাওলানা',
  moulana: 'মাওলানা',
  sri: 'শ্রী',
  sree: 'শ্রী',
  abdul: 'আবদুল',
  abdur: 'আবদুর',
  abdus: 'আবদুস',
  abdullah: 'আবদুল্লাহ',
  abu: 'আবু',
  al: 'আল',
  ahmed: 'আহমেদ',
  ahmad: 'আহমদ',
  akter: 'আক্তার',
  akhter: 'আক্তার',
  akhtar: 'আক্তার',
  ali: 'আলী',
  amin: 'আমিন',
  aminul: 'আমিনুল',
  anis: 'আনিস',
  anisur: 'আনিসুর',
  ariful: 'আরিফুল',
  ashik: 'আশিক',
  ashiq: 'আশিক',
  ashraful: 'আশরাফুল',
  ayesha: 'আয়েশা',
  aisha: 'আয়েশা',
  aziz: 'আজিজ',
  babul: 'বাবুল',
  begum: 'বেগম',
  binte: 'বিনতে',
  biswas: 'বিশ্বাস',
  chowdhury: 'চৌধুরী',
  das: 'দাস',
  dewan: 'দেওয়ান',
  delwar: 'দেলোয়ার',
  dutta: 'দত্ত',
  emran: 'ইমরান',
  imran: 'ইমরান',
  farhana: 'ফারহানা',
  farid: 'ফরিদ',
  faruk: 'ফারুক',
  faruque: 'ফারুক',
  fatema: 'ফাতেমা',
  fatima: 'ফাতেমা',
  firoz: 'ফিরোজ',
  habib: 'হাবিব',
  habibur: 'হাবিবুর',
  halim: 'হালিম',
  hamid: 'হামিদ',
  haque: 'হক',
  hoque: 'হক',
  hasan: 'হাসান',
  hassan: 'হাসান',
  hasina: 'হাসিনা',
  hossain: 'হোসেন',
  hussain: 'হোসেন',
  hossein: 'হোসেন',
  humayun: 'হুমায়ূন',
  ibrahim: 'ইব্রাহিম',
  iqbal: 'ইকবাল',
  islam: 'ইসলাম',
  ismail: 'ইসমাইল',
  jahan: 'জাহান',
  jahangir: 'জাহাঙ্গীর',
  jahid: 'জাহিদ',
  jamal: 'জামাল',
  jannat: 'জান্নাত',
  jannatul: 'জান্নাতুল',
  kabir: 'কবীর',
  kader: 'কাদের',
  qader: 'কাদের',
  kamal: 'কামাল',
  kamrul: 'কামরুল',
  karim: 'করিম',
  khaled: 'খালেদ',
  khalid: 'খালিদ',
  khaleque: 'খালেক',
  khalek: 'খালেক',
  khalil: 'খলিল',
  khan: 'খান',
  khatun: 'খাতুন',
  mahbub: 'মাহবুব',
  mahmud: 'মাহমুদ',
  mahmood: 'মাহমুদ',
  mahmuda: 'মাহমুদা',
  mamun: 'মামুন',
  manik: 'মানিক',
  mannan: 'মান্নান',
  masud: 'মাসুদ',
  masum: 'মাসুম',
  mehedi: 'মেহেদী',
  mehdi: 'মেহেদী',
  miah: 'মিয়া',
  mia: 'মিয়া',
  mim: 'মিম',
  mizan: 'মিজান',
  mizanur: 'মিজানুর',
  mokbul: 'মকবুল',
  monir: 'মনির',
  monirul: 'মনিরুল',
  morshed: 'মোরশেদ',
  mostafa: 'মোস্তফা',
  mustafa: 'মোস্তফা',
  motiur: 'মতিউর',
  naim: 'নাঈম',
  nayem: 'নাঈম',
  nasir: 'নাসির',
  nasrin: 'নাসরিন',
  nazmul: 'নাজমুল',
  naznin: 'নাজনীন',
  noor: 'নূর',
  nur: 'নূর',
  nurul: 'নূরুল',
  nusrat: 'নুসরাত',
  omar: 'ওমর',
  umar: 'ওমর',
  parveen: 'পারভীন',
  parvin: 'পারভীন',
  paul: 'পাল',
  pal: 'পাল',
  rabbi: 'রাব্বি',
  rafi: 'রাফি',
  rafiq: 'রফিক',
  rafiqul: 'রফিকুল',
  rahaman: 'রহমান',
  rahman: 'রহমান',
  rahim: 'রহিম',
  raisa: 'রাইসা',
  rakib: 'রাকিব',
  rana: 'রানা',
  rashed: 'রাশেদ',
  rashid: 'রশিদ',
  rayhan: 'রায়হান',
  raihan: 'রায়হান',
  reza: 'রেজা',
  riaz: 'রিয়াজ',
  ripon: 'রিপন',
  rokeya: 'রোকেয়া',
  roy: 'রয়',
  rubel: 'রুবেল',
  ruhul: 'রুহুল',
  saad: 'সাদ',
  sad: 'সাদ',
  sabbir: 'সাব্বির',
  sadia: 'সাদিয়া',
  sadiq: 'সাদিক',
  saiful: 'সাইফুল',
  sajib: 'সজীব',
  sajeeb: 'সজীব',
  sakib: 'সাকিব',
  shakib: 'শাকিব',
  salam: 'সালাম',
  salma: 'সালমা',
  salman: 'সালমান',
  sarkar: 'সরকার',
  sarker: 'সরকার',
  sattar: 'সাত্তার',
  sen: 'সেন',
  shah: 'শাহ',
  shahed: 'শাহেদ',
  shahid: 'শহীদ',
  shahidul: 'শহীদুল',
  shahin: 'শাহীন',
  shamim: 'শামীম',
  shamsul: 'শামসুল',
  shanto: 'শান্ত',
  sharif: 'শরিফ',
  shirin: 'শিরিন',
  sohag: 'সোহাগ',
  sohel: 'সোহেল',
  sultana: 'সুলতানা',
  sumaiya: 'সুমাইয়া',
  sumaya: 'সুমাইয়া',
  sumon: 'সুমন',
  tanjila: 'তানজিলা',
  tanzila: 'তানজিলা',
  tanjina: 'তানজিনা',
  tanvir: 'তানভীর',
  tariq: 'তারিক',
  tarek: 'তারেক',
  tasnim: 'তাসনিম',
  tauhid: 'তৌহিদ',
  towhid: 'তৌহিদ',
  uddin: 'উদ্দিন',
  ullah: 'উল্লাহ',
  yasin: 'ইয়াসিন',
  yeasin: 'ইয়াসিন',
  yusuf: 'ইউসুফ',
  yousuf: 'ইউসুফ',
  zahid: 'জাহিদ',
  zakir: 'জাকির',
  zaman: 'জামান',
};

const BN_VOWELS: ReadonlyArray<readonly [string, string, string]> = [
  ['ia', 'ইয়া', 'িয়া'],
  ['ai', 'আই', 'াই'],
  ['ay', 'আয়', 'ায়'],
  ['au', 'ঔ', 'ৌ'],
  ['ou', 'ঔ', 'ৌ'],
  ['ei', 'এই', 'েই'],
  ['ey', 'এই', 'েই'],
  ['oi', 'ঐ', 'ৈ'],
  ['oy', 'ঐ', 'য়'],
  ['oo', 'উ', 'ু'],
  ['ee', 'ঈ', 'ী'],
  ['ea', 'ই', 'ি'],
  ['a', 'আ', 'া'],
  ['e', 'এ', 'ে'],
  ['i', 'ই', 'ি'],
  ['o', 'ও', 'ো'],
  ['u', 'উ', 'ু'],
];

const BN_CONSONANTS: ReadonlyArray<readonly [string, string]> = [
  ['chh', 'ছ'],
  ['sh', 'শ'],
  ['ch', 'চ'],
  ['kh', 'খ'],
  ['gh', 'ঘ'],
  ['jh', 'ঝ'],
  ['th', 'থ'],
  ['dh', 'ধ'],
  ['ph', 'ফ'],
  ['bh', 'ভ'],
  ['rh', 'ঢ়'],
  ['bb', 'ব্ব'],
  ['dd', 'দ্দ'],
  ['ll', 'ল্ল'],
  ['mm', 'ম্ম'],
  ['nn', 'ন্ন'],
  ['tt', 'ত্ত'],
  ['ss', 'স'],
  ['b', 'ব'],
  ['d', 'দ'],
  ['f', 'ফ'],
  ['g', 'গ'],
  ['h', 'হ'],
  ['j', 'জ'],
  ['k', 'ক'],
  ['l', 'ল'],
  ['m', 'ম'],
  ['n', 'ন'],
  ['p', 'প'],
  ['q', 'ক'],
  ['r', 'র'],
  ['s', 'স'],
  ['t', 'ত'],
  ['v', 'ভ'],
  ['w', 'ও'],
  ['x', 'ক্স'],
  ['z', 'জ'],
];

function transliterateWordBn(word: string): string {
  const clean = word.toLowerCase();
  const key = clean.replace(/\.+$/g, '');
  if (!key) return word;
  const exact = NAME_TOKEN_BN[key];
  if (exact) return exact;

  let out = '';
  let i = 0;
  let afterConsonant = false;

  while (i < key.length) {
    const rest = key.slice(i);

    if (rest.startsWith('ng')) {
      const nextCh = key[i + 2];
      const nextIsVowel = nextCh !== undefined && 'aeiouy'.includes(nextCh);
      if (nextIsVowel) {
        out += 'ঙ';
        afterConsonant = true;
      } else {
        out += 'ং';
        afterConsonant = false;
      }
      i += 2;
      continue;
    }

    if (rest[0] === 'c') {
      const next = rest[1] ?? '';
      out += 'eiy'.includes(next) ? 'স' : 'ক';
      afterConsonant = true;
      i += 1;
      continue;
    }

    if (rest[0] === 'y') {
      if (i === 0) {
        out += 'ই';
      } else if (afterConsonant) {
        out += 'ি';
      } else {
        out += 'য়';
      }
      afterConsonant = false;
      i += 1;
      continue;
    }

    const vMatch = BN_VOWELS.find(([pat]) => rest.startsWith(pat));
    if (vMatch) {
      out += afterConsonant ? vMatch[2] : vMatch[1];
      afterConsonant = false;
      i += vMatch[0].length;
      continue;
    }

    const cMatch = BN_CONSONANTS.find(([pat]) => rest.startsWith(pat));
    if (cMatch) {
      out += cMatch[1];
      afterConsonant = true;
      i += cMatch[0].length;
      continue;
    }

    out += key[i];
    afterConsonant = false;
    i += 1;
  }

  return out;
}

/**
 * Phonetic English -> Bangla transliterator for Bangladeshi student names.
 * Leaves text untouched when it already contains Bangla script.
 */
export function transliterateNameToBn(name?: string | null): string {
  const raw = (name ?? '').trim();
  if (!raw) return '';
  if (/[\u0980-\u09FF]/.test(raw)) return raw;
  return raw
    .split(/(\s+|-)/)
    .map((part) => (/^[A-Za-z.]+$/.test(part) ? transliterateWordBn(part) : part))
    .join('');
}

/**
 * Display name for a student respecting [lang]. In Bangla mode, prefers an
 * explicit stored `fullNameBn` override and otherwise auto-transliterates.
 */
export function studentDisplayName(
  studentOrName:
    | { fullName?: string | null; fullNameBn?: string | null }
    | string
    | null
    | undefined,
  explicitBnOrLang?: string | Lang | null,
  maybeLang?: Lang,
): string {
  let enName = '';
  let bnName = '';
  let lang: Lang = currentLang;

  if (typeof studentOrName === 'string' || studentOrName === null || studentOrName === undefined) {
    enName = (studentOrName ?? '').trim();
    if (explicitBnOrLang === 'en' || explicitBnOrLang === 'bn') {
      lang = explicitBnOrLang;
    } else {
      bnName = (explicitBnOrLang ?? '').trim();
      lang = maybeLang ?? currentLang;
    }
  } else {
    enName = (studentOrName.fullName ?? '').trim();
    bnName = (studentOrName.fullNameBn ?? '').trim();
    if (explicitBnOrLang === 'en' || explicitBnOrLang === 'bn') {
      lang = explicitBnOrLang;
    } else if (typeof explicitBnOrLang === 'string' && explicitBnOrLang.trim()) {
      bnName = explicitBnOrLang.trim();
      lang = maybeLang ?? currentLang;
    } else {
      lang = maybeLang ?? currentLang;
    }
  }

  if (lang === 'en') return enName;
  if (bnName) return bnName;
  return transliterateNameToBn(enName);
}
