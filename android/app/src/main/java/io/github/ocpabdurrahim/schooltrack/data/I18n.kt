package io.github.ocpabdurrahim.schooltrack.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class AppLang { EN, BN }

/**
 * Shared bilingual English / Bangla state, Bangla digit conversion,
 * subject Bangla mapping, and domain dictionary — the Kotlin twin of web/src/i18n.ts.
 *
 * Grade letters (A+, A, A-, B, C, D, F, -) and GPA points (e.g. 5.00) are
 * intentionally kept English-only in both modes.
 */
object AppI18n {
    private const val PREFS = "schooltrack.lang"
    private const val KEY_LANG = "lang"
    private val BANGLA_DIGITS = charArrayOf('০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯')

    private val _lang = MutableStateFlow(AppLang.EN)
    val lang: StateFlow<AppLang> = _lang.asStateFlow()

    @Volatile
    private var prefs: SharedPreferences? = null

    fun init(context: Context) {
        val sp = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs = sp
        val saved = sp.getString(KEY_LANG, "en")
        _lang.value = if (saved == "bn") AppLang.BN else AppLang.EN
    }

    fun current(): AppLang = _lang.value

    fun setLang(next: AppLang) {
        if (_lang.value == next) return
        _lang.value = next
        prefs?.edit()?.putString(KEY_LANG, if (next == AppLang.BN) "bn" else "en")?.apply()
    }

    /** Converts Bangla digits (০-৯) to ASCII digits (0-9). */
    fun normalizeBanglaDigits(raw: String): String {
        val sb = StringBuilder(raw.length)
        for (ch in raw) {
            if (ch in '০'..'৯') {
                sb.append(('0'.code + (ch.code - '০'.code)).toChar())
            } else {
                sb.append(ch)
            }
        }
        return sb.toString()
    }

    /** Converts ASCII digits (0-9) to Bangla digits (০-৯). */
    fun toBanglaDigits(raw: String): String {
        val sb = StringBuilder(raw.length)
        for (ch in raw) {
            if (ch in '0'..'9') {
                sb.append(BANGLA_DIGITS[ch.code - '0'.code])
            } else {
                sb.append(ch)
            }
        }
        return sb.toString()
    }

    fun fmtNum(value: Any?, language: AppLang = _lang.value, fallback: String = "—"): String {
        if (value == null) return fallback
        val s = value.toString()
        if (s.isBlank()) return fallback
        return if (language == AppLang.BN) toBanglaDigits(s) else normalizeBanglaDigits(s)
    }

    fun fmtMark(value: Double?, language: AppLang = _lang.value, fallback: String = "—"): String {
        if (value == null || value.isNaN()) return fallback
        val text = if (value == value.toLong().toDouble()) {
            value.toLong().toString()
        } else {
            value.toString()
        }
        return if (language == AppLang.BN) toBanglaDigits(text) else text
    }

    fun fmtMarkInput(value: Double?, language: AppLang = _lang.value): String {
        if (value == null || value.isNaN()) return ""
        val text = if (value == value.toLong().toDouble()) {
            value.toLong().toString()
        } else {
            value.toString()
        }
        return if (language == AppLang.BN) toBanglaDigits(text) else text
    }

    private val SUBJECT_BN_EXACT = mapOf(
        "bangla" to "বাংলা",
        "bengali" to "বাংলা",
        "bangla 1st" to "বাংলা ১ম পত্র",
        "bangla 1st paper" to "বাংলা ১ম পত্র",
        "bangla first paper" to "বাংলা ১ম পত্র",
        "bangla 2nd" to "বাংলা ২য় পত্র",
        "bangla 2nd paper" to "বাংলা ২য় পত্র",
        "bangla second paper" to "বাংলা ২য় পত্র",
        "english" to "ইংরেজি",
        "english 1st" to "ইংরেজি ১ম পত্র",
        "english 1st paper" to "ইংরেজি ১ম পত্র",
        "english first paper" to "ইংরেজি ১ম পত্র",
        "english 2nd" to "ইংরেজি ২য় পত্র",
        "english 2nd paper" to "ইংরেজি ২য় পত্র",
        "english second paper" to "ইংরেজি ২য় পত্র",
        "mathematics" to "গণিত",
        "math" to "গণিত",
        "general mathematics" to "সাধারণ গণিত",
        "higher mathematics" to "উচ্চতর গণিত",
        "higher math" to "উচ্চতর গণিত",
        "science" to "বিজ্ঞান",
        "general science" to "সাধারণ বিজ্ঞান",
        "bangladesh and global studies" to "বাংলাদেশ ও বিশ্বপরিচয়",
        "bangladesh & global studies" to "বাংলাদেশ ও বিশ্বপরিচয়",
        "bgs" to "বাংলাদেশ ও বিশ্বপরিচয়",
        "social science" to "সমাজবিজ্ঞান",
        "history and social science" to "ইতিহাস ও সামাজিক বিজ্ঞান",
        "history of bangladesh and world civilization" to "বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা",
        "history" to "ইতিহাস",
        "geography and environment" to "ভূগোল ও পরিবেশ",
        "geography" to "ভূগোল",
        "civics and citizenship" to "পৌরনীতি ও নাগরিকতা",
        "civics" to "পৌরনীতি",
        "economics" to "অর্থনীতি",
        "ict" to "তথ্য ও যোগাযোগ প্রযুক্তি",
        "information and communication technology" to "তথ্য ও যোগাযোগ প্রযুক্তি",
        "digital technology" to "ডিজিটাল প্রযুক্তি",
        "islam and moral education" to "ইসলাম ও নৈতিক শিক্ষা",
        "islam & moral education" to "ইসলাম ও নৈতিক শিক্ষা",
        "islamic studies" to "ইসলাম শিক্ষা",
        "islam" to "ইসলাম শিক্ষা",
        "hindu religion and moral education" to "হিন্দুধর্ম ও নৈতিক শিক্ষা",
        "hindu religion & moral education" to "হিন্দুধর্ম ও নৈতিক শিক্ষা",
        "hindu studies" to "হিন্দুধর্ম শিক্ষা",
        "hinduism" to "হিন্দুধর্ম শিক্ষা",
        "hindu" to "হিন্দুধর্ম শিক্ষা",
        "christian religion and moral education" to "খ্রিষ্টধর্ম ও নৈতিক শিক্ষা",
        "buddhist religion and moral education" to "বৌদ্ধধর্ম ও নৈতিক শিক্ষা",
        "physics" to "পদার্থবিজ্ঞান",
        "chemistry" to "রসায়ন",
        "biology" to "জীববিজ্ঞান",
        "accounting" to "হিসাববিজ্ঞান",
        "finance and banking" to "ফিন্যান্স ও ব্যাংকিং",
        "finance & banking" to "ফিন্যান্স ও ব্যাংকিং",
        "business entrepreneurship" to "ব্যবসায় উদ্যোগ",
        "agriculture studies" to "কৃষিশিক্ষা",
        "agriculture" to "কৃষিশিক্ষা",
        "home science" to "গার্হস্থ্য বিজ্ঞান",
        "physical education" to "শারীরিক শিক্ষা",
        "physical education and health" to "শারীরিক শিক্ষা ও স্বাস্থ্য",
        "wellbeing" to "স্বাস্থ্য সুরক্ষা",
        "health protection" to "স্বাস্থ্য সুরক্ষা",
        "arts and crafts" to "চারু ও কারুকলা",
        "art and culture" to "শিল্প ও সংস্কৃতি",
        "work and life oriented education" to "কর্ম ও জীবনমুখী শিক্ষা",
        "life and livelihood" to "জীবন ও জীবিকা",
        "career education" to "ক্যারিয়ার শিক্ষা",
    )

    private val PARTS_BN = mapOf(
        "CQ" to "সৃজনশীল",
        "MCQ" to "বহুনির্বাচনি",
        "PRACTICAL" to "ব্যবহারিক",
        "WRITTEN" to "লিখিত",
    )

    private val PART_SUFFIX_REGEX = Regex("^(.*?)\\s+(CQ|MCQ|PRACTICAL|WRITTEN)$", RegexOption.IGNORE_CASE)
    private val PAPER_REGEX = Regex("^(.*?)\\s+(1st|first|2nd|second)(?:\\s+paper)?$", RegexOption.IGNORE_CASE)
    private val CLASS_REGEX = Regex("^(?:Class|Grade)\\s+(\\d+)(.*)$", RegexOption.IGNORE_CASE)

    fun trPart(partName: String, language: AppLang = _lang.value): String {
        if (language == AppLang.EN) return partName
        val key = partName.trim().uppercase()
        PARTS_BN[key]?.let { return it }
        val m = PART_SUFFIX_REGEX.matchEntire(partName.trim())
        if (m != null) {
            val baseBn = autoBanglaSubjectName(m.groupValues[1]).ifEmpty { m.groupValues[1] }
            val pBn = PARTS_BN[m.groupValues[2].uppercase()] ?: m.groupValues[2]
            return "$baseBn ($pBn)"
        }
        return partName
    }

    fun autoBanglaSubjectName(englishName: String): String {
        val clean = englishName.trim()
        if (clean.isEmpty()) return ""
        SUBJECT_BN_EXACT[clean.lowercase()]?.let { return it }

        PART_SUFFIX_REGEX.matchEntire(clean)?.let { m ->
            val baseBn = autoBanglaSubjectName(m.groupValues[1])
            val partBn = trPart(m.groupValues[2], AppLang.BN)
            return if (baseBn.isNotEmpty()) "$baseBn $partBn" else "${m.groupValues[1]} $partBn"
        }

        PAPER_REGEX.matchEntire(clean)?.let { m ->
            val baseBn = SUBJECT_BN_EXACT[m.groupValues[1].trim().lowercase()]
            if (baseBn != null) {
                val numBn = if (m.groupValues[2].startsWith("1") || m.groupValues[2].equals("first", true)) {
                    "১ম পত্র"
                } else {
                    "২য় পত্র"
                }
                return "$baseBn $numBn"
            }
        }
        return ""
    }

    fun subjectDisplayName(subjectName: String, subjectNameBn: String?, language: AppLang = _lang.value): String {
        if (language == AppLang.EN) return subjectName
        val stored = subjectNameBn?.trim().orEmpty()
        if (stored.isNotEmpty()) return stored
        return autoBanglaSubjectName(subjectName).ifEmpty { subjectName }
    }

    fun trClassName(className: String, language: AppLang = _lang.value): String {
        if (language == AppLang.EN) return className
        val trimmed = className.trim()
        val ordMap = mapOf(
            "1" to "১ম", "2" to "২য়", "3" to "৩য়", "4" to "৪র্থ", "5" to "৫ম",
            "6" to "৬ষ্ঠ", "7" to "৭ম", "8" to "৮ম", "9" to "৯ম", "10" to "১০ম",
            "11" to "১১শ", "12" to "১২শ",
        )
        val m = CLASS_REGEX.matchEntire(trimmed)
        if (m != null) {
            val ord = ordMap[m.groupValues[1]] ?: toBanglaDigits(m.groupValues[1])
            val rest = m.groupValues[2].trim()
            val restBn = if (rest.isNotEmpty()) " (${tr(rest, AppLang.BN)})" else ""
            return "$ord শ্রেণি$restBn"
        }
        return tr(trimmed, AppLang.BN)
    }

    fun trExamName(examName: String, language: AppLang = _lang.value): String {
        if (language == AppLang.EN) return examName
        var s = examName
            .replace(Regex("Half\\s*Yearly\\s*Exam", RegexOption.IGNORE_CASE), "অর্ধবার্ষিক পরীক্ষা")
            .replace(Regex("Annual\\s*Exam", RegexOption.IGNORE_CASE), "বার্ষিক পরীক্ষা")
            .replace(Regex("Pre[-\\s]*Test(?:\\s*Exam)?", RegexOption.IGNORE_CASE), "প্রাক-নির্বাচনী পরীক্ষা")
            .replace(Regex("Test\\s*Exam", RegexOption.IGNORE_CASE), "নির্বাচনী পরীক্ষা")
            .replace(Regex("Model\\s*Test", RegexOption.IGNORE_CASE), "মডেল টেস্ট")
            .replace(Regex("First\\s*Terminal(?:\\s*Exam)?", RegexOption.IGNORE_CASE), "১ম সাময়িক পরীক্ষা")
            .replace(Regex("Second\\s*Terminal(?:\\s*Exam)?", RegexOption.IGNORE_CASE), "২য় সাময়িক পরীক্ষা")
            .replace(Regex("Final\\s*Exam", RegexOption.IGNORE_CASE), "চূড়ান্ত পরীক্ষা")
        s = s.replace(Regex("\\b(\\d{4})\\b")) { m -> toBanglaDigits(m.value) }
        return s
    }

    private val PHRASES = mapOf(
        "Home" to "হোম",
        "Sign out" to "সাইন আউট",
        "Sign in" to "সাইন ইন",
        "Signing in…" to "সাইন ইন হচ্ছে…",
        "Forgot your password?" to "পাসওয়ার্ড ভুলে গেছেন?",
        "Students" to "শিক্ষার্থী",
        "Attendance" to "উপস্থিতি",
        "Exams" to "পরীক্ষা",
        "Results" to "ফলাফল",
        "Archive" to "আর্কাইভ",
        "Fees" to "ফি ও বেতন",
        "Finance" to "আয়-ব্যয়",
        "Setup" to "সেটআপ",
        "All students" to "সকল শিক্ষার্থী",
        "Add a student" to "নতুন শিক্ষার্থী",
        "Add many students" to "একসাথে অনেক শিক্ষার্থী",
        "Certificates" to "সনদপত্র",
        "Subjects" to "বিষয়সমূহ",
        "Class routine" to "ক্লাস রুটিন",
        "Today's register" to "আজকের হাজিরা",
        "Scan ID cards" to "আইডি কার্ড স্ক্যান",
        "Monthly sheet" to "মাসিক হাজিরা শিট",
        "Low attendance" to "কম উপস্থিতি",
        "Holidays" to "ছুটির দিন",
        "Enter marks" to "নম্বর এন্ট্রি",
        "Quick entry" to "দ্রুত নম্বর এন্ট্রি",
        "Scan a mark sheet" to "নম্বরপত্র স্ক্যান",
        "Seat plan" to "আসন বিন্যাস",
        "Admit cards" to "প্রবেশপত্র",
        "Exam routine" to "পরীক্ষার রুটিন",
        "Exams and subjects" to "পরীক্ষা ও বিষয় সেটআপ",
        "Result sheets" to "ফলাফল শিট",
        "Mark sheets" to "নম্বরপত্র",
        "Progress report" to "অগ্রগতি প্রতিবেদন",
        "Move a class up" to "পরবর্তী শ্রেণিতে উত্তীর্ণ",
        "Students info" to "শিক্ষার্থীর তথ্য",
        "Results info" to "ফলাফলের তথ্য",
        "Attendance info" to "উপস্থিতির তথ্য",
        "Fee info" to "ফি ও বেতনের তথ্য",
        "Collect a fee" to "ফি আদায়",
        "Receipts" to "রসিদসমূহ",
        "Dues" to "বকেয়া",
        "Fee setup" to "ফি সেটআপ",
        "Expenses" to "ব্যয়",
        "Income and expense" to "আয় ও ব্যয়",
        "Pay salary" to "বেতন প্রদান",
        "Salary register" to "বেতন রেজিস্টার",
        "Salary structure" to "বেতন কাঠামো",
        "Classes and sections" to "শ্রেণি ও শাখা",
        "Staff" to "শিক্ষক ও কর্মচারী",
        "Who can sign in" to "ব্যবহারকারী ও অ্যাক্সেস",
        "School setup" to "বিদ্যালয় সেটআপ",
        "New session" to "নতুন শিক্ষাবর্ষ",
        "Backup" to "ব্যাকআপ",
        "Courses" to "কোর্সসমূহ",
        "Course signups" to "কোর্স আবেদন",
        "Back" to "ফিরে যান",
        "Save" to "সংরক্ষণ করুন",
        "Saving…" to "সংরক্ষণ হচ্ছে…",
        "Cancel" to "বাতিল",
        "Edit" to "সম্পাদনা",
        "Remove" to "মুছুন",
        "Delete" to "মুছে ফেলুন",
        "Confirm" to "নিশ্চিত করুন",
        "Print" to "প্রিন্ট",
        "Print / PDF" to "প্রিন্ট / পিডিএফ",
        "Clear" to "পরিষ্কার",
        "Sync now" to "সিঙ্ক করুন",
        "Dismiss" to "বন্ধ",
        "Administrator" to "অ্যাডমিন",
        "Class Teacher" to "শ্রেণি শিক্ষক",
        "Teacher" to "শিক্ষক",
        "Accounts" to "হিসাবরক্ষক",
        "Office" to "অফিস সহকারী",
        "Guardian" to "অভিভাবক",
        "Subject" to "বিষয়",
        "Subject name" to "বিষয়ের নাম (ইংরেজি)",
        "Bangla name" to "বাংলা নাম",
        "Bangla" to "বাংলা",
        "Code" to "কোড",
        "Full marks" to "পূর্ণমান",
        "All classes" to "সকল শ্রেণি",
        "All my classes" to "আমার সকল শ্রেণি",
        "All groups" to "সকল বিভাগ",
        "Class" to "শ্রেণি",
        "Section" to "শাখা",
        "Group" to "বিভাগ",
        "Session" to "শিক্ষাবর্ষ",
        "4th subject only" to "শুধু ৪র্থ বিষয়",
        "+ Add subject" to "+ নতুন বিষয়",
        "Save subject" to "বিষয় সংরক্ষণ করুন",
        "Optional (4th subject)" to "ঐচ্ছিক (৪র্থ বিষয়)",
        "Roll" to "রোল",
        "Name" to "নাম",
        "Student" to "শিক্ষার্থী",
        "Father" to "পিতার নাম",
        "Mother" to "মাতার নাম",
        "Religion" to "ধর্ম",
        "Gender" to "লিঙ্গ",
        "Present" to "উপস্থিত",
        "Absent" to "অনুপস্থিত",
        "Late" to "বিলম্বে",
        "Leave" to "ছুটি",
        "Mark" to "নম্বর",
        "Marks" to "নম্বর",
        "Save marks" to "নম্বর সংরক্ষণ করুন",
        "GPA" to "জিপিএ",
        "Grade" to "গ্রেড",
        "Letter Grade" to "লেটার গ্রেড",
        "Grade Point" to "গ্রেড পয়েন্ট",
        "Position" to "মেধাক্রম",
        "PASS" to "উত্তীর্ণ",
        "FAIL" to "অকৃতকার্য",
        "Result" to "ফলাফল",
        "Total" to "মোট",
        "Total Marks" to "মোট নম্বর",
        "Highest" to "সর্বোচ্চ",
        "Average" to "গড়",
        "PAID" to "পরিশোধিত",
        "UNPAID" to "অপরিশোধিত",
        "Due" to "বকেয়া",
        "Science" to "বিজ্ঞান",
        "Humanities" to "মানবিক",
        "Business Studies" to "ব্যবসায় শিক্ষা",
        "Islam" to "ইসলাম",
        "Hindu" to "হিন্দু",
        "Other" to "অন্যান্য",
        "Regular" to "নিয়মিত",
        "Scholarship" to "বৃত্তিপ্রাপ্ত",
        "Donor family" to "দাতা পরিবার",
        "Half fee" to "অর্ধবেতন",
        "Irregular" to "অনিয়মিত",
        "Left on TC" to "টিসি নিয়ে চলে গেছে",
        "Running" to "নিয়মিত",
        "Offline mode — changes save locally" to "অফলাইন মোড — তথ্য ফোনে সংরক্ষিত হচ্ছে",
        "Sync error" to "সিঙ্ক ত্রুটি",
    )

    fun tr(en: String, language: AppLang = _lang.value): String {
        if (language == AppLang.EN) return en
        PHRASES[en]?.let { return it }
        if (en == "Mark cannot be negative") return "নম্বর ঋণাত্মক হতে পারবে না"
        if (en.startsWith("Max ")) return "সর্বোচ্চ ${toBanglaDigits(en.removePrefix("Max "))}"
        if (en.startsWith("Enter a valid mark (")) {
            val inner = en.removePrefix("Enter a valid mark (").removeSuffix(")")
            return "সঠিক নম্বর লিখুন (${toBanglaDigits(inner)})"
        }
        return en
    }

    fun bi(en: String, bn: String, language: AppLang = _lang.value): String =
        if (language == AppLang.BN) bn else en
}
