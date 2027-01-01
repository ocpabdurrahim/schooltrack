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
        "higher maths" to "উচ্চতর গণিত",
        "higher math" to "উচ্চতর গণিত",
        "h.math" to "উচ্চতর গণিত",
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
        "agriculture studies" to "কৃষি শিক্ষা",
        "agricultural studies" to "কৃষি শিক্ষা",
        "agriculture" to "কৃষি শিক্ষা",
        "agri" to "কৃষি শিক্ষা",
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
        "Add student" to "নতুন শিক্ষার্থী",
        "Add many students" to "একসাথে অনেক শিক্ষার্থী",
        "My profile" to "আমার প্রোফাইল",
        "App update" to "অ্যাপ আপডেট",
        "My children" to "আমার সন্তানেরা",
        "Go straight to" to "সরাসরি যান",
        "GO STRAIGHT TO" to "সরাসরি যান",
        "Mark attendance" to "উপস্থিতি নিন",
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
        "Progress report" to "প্রগতিপত্র",
        "Progress Report" to "প্রগতিপত্র",
        "Move a class up" to "পরবর্তী শ্রেণিতে উত্তীর্ণ",
        "Students info" to "শিক্ষার্থীর তথ্য",
        "Results info" to "ফলাফলের তথ্য",
        "Attendance info" to "উপস্থিতির তথ্য",
        "Fee info" to "ফি ও বেতনের তথ্য",
        "Collect a fee" to "ফি আদায়",
        "Collect fee" to "ফি আদায়",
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

    const val MATKHOLA_NAME_BN = "মঠখোলা বহুমুখী উচ্চ বিদ্যালয়"
    const val MATKHOLA_ADDRESS_BN = "মঠখোলা, পাকুন্দিয়া, কিশোরগঞ্জ"

    private val MATKHOLA_NAME_RE = Regex("matkhola|1941|ml\\s*high\\s*school", RegexOption.IGNORE_CASE)
    private val MATKHOLA_ADDR_RE = Regex("matkhola|pakundia|kishoreganj", RegexOption.IGNORE_CASE)

    fun schoolNameFor(
        englishName: String?,
        explicitBn: String? = null,
        language: AppLang = _lang.value,
    ): String {
        val en = englishName?.trim().orEmpty()
        if (language == AppLang.EN) return en.ifEmpty { "School" }
        val stored = explicitBn?.trim().orEmpty()
        if (stored.isNotEmpty()) return stored
        if (MATKHOLA_NAME_RE.containsMatchIn(en)) return MATKHOLA_NAME_BN
        return en.ifEmpty { "বিদ্যালয়" }
    }

    fun schoolAddressFor(
        englishAddress: String?,
        explicitBn: String? = null,
        language: AppLang = _lang.value,
    ): String {
        val en = englishAddress?.trim().orEmpty()
        if (language == AppLang.EN) return en
        val stored = explicitBn?.trim().orEmpty()
        if (stored.isNotEmpty()) return stored
        if (MATKHOLA_ADDR_RE.containsMatchIn(en)) return MATKHOLA_ADDRESS_BN
        return en
    }

    private val NAME_TOKEN_BN = mapOf(
        "md" to "মোঃ",
        "mohammad" to "মোহাম্মদ",
        "mohammed" to "মোহাম্মদ",
        "muhammad" to "মুহাম্মদ",
        "muhammed" to "মুহাম্মদ",
        "mst" to "মোছাঃ",
        "mosammat" to "মোসাম্মৎ",
        "musammat" to "মোসাম্মৎ",
        "sk" to "শেখ",
        "sheikh" to "শেখ",
        "shekh" to "শেখ",
        "syed" to "সৈয়দ",
        "saiyed" to "সৈয়দ",
        "kazi" to "কাজী",
        "qazi" to "কাজী",
        "khandaker" to "খন্দকার",
        "khandakar" to "খন্দকার",
        "khondokar" to "খন্দকার",
        "hafez" to "হাফেজ",
        "maulana" to "মাওলানা",
        "moulana" to "মাওলানা",
        "sri" to "শ্রী",
        "sree" to "শ্রী",
        "abdul" to "আবদুল",
        "abdur" to "আবদুর",
        "abdus" to "আবদুস",
        "abdullah" to "আবদুল্লাহ",
        "abu" to "আবু",
        "al" to "আল",
        "ahmed" to "আহমেদ",
        "ahmad" to "আহমদ",
        "akter" to "আক্তার",
        "akhter" to "আক্তার",
        "akhtar" to "আক্তার",
        "ali" to "আলী",
        "amin" to "আমিন",
        "aminul" to "আমিনুল",
        "anis" to "আনিস",
        "anisur" to "আনিসুর",
        "ariful" to "আরিফুল",
        "ashik" to "আশিক",
        "ashiq" to "আশিক",
        "ashraful" to "আশরাফুল",
        "ayesha" to "আয়েশা",
        "aisha" to "আয়েশা",
        "aziz" to "আজিজ",
        "babul" to "বাবুল",
        "begum" to "বেগম",
        "binte" to "বিনতে",
        "biswas" to "বিশ্বাস",
        "chowdhury" to "চৌধুরী",
        "das" to "দাস",
        "dewan" to "দেওয়ান",
        "delwar" to "দেলোয়ার",
        "dutta" to "দত্ত",
        "emran" to "ইমরান",
        "imran" to "ইমরান",
        "farhana" to "ফারহানা",
        "farid" to "ফরিদ",
        "faruk" to "ফারুক",
        "faruque" to "ফারুক",
        "fatema" to "ফাতেমা",
        "fatima" to "ফাতেমা",
        "firoz" to "ফিরোজ",
        "habib" to "হাবিব",
        "habibur" to "হাবিবুর",
        "halim" to "হালিম",
        "hamid" to "হামিদ",
        "haque" to "হক",
        "hoque" to "হক",
        "hasan" to "হাসান",
        "hassan" to "হাসান",
        "hasina" to "হাসিনা",
        "hossain" to "হোসেন",
        "hussain" to "হোসেন",
        "hossein" to "হোসেন",
        "humayun" to "হুমায়ূন",
        "ibrahim" to "ইব্রাহিম",
        "iqbal" to "ইকবাল",
        "islam" to "ইসলাম",
        "ismail" to "ইসমাইল",
        "jahan" to "জাহান",
        "jahangir" to "জাহাঙ্গীর",
        "jahid" to "জাহিদ",
        "jamal" to "জামাল",
        "jannat" to "জান্নাত",
        "jannatul" to "জান্নাতুল",
        "kabir" to "কবীর",
        "kader" to "কাদের",
        "qader" to "কাদের",
        "kamal" to "কামাল",
        "kamrul" to "কামরুল",
        "karim" to "করিম",
        "khaled" to "খালেদ",
        "khalid" to "খালিদ",
        "khaleque" to "খালেক",
        "khalek" to "খালেক",
        "khalil" to "খলিল",
        "khan" to "খান",
        "khatun" to "খাতুন",
        "mahbub" to "মাহবুব",
        "mahmud" to "মাহমুদ",
        "mahmood" to "মাহমুদ",
        "mahmuda" to "মাহমুদা",
        "mamun" to "মামুন",
        "manik" to "মানিক",
        "mannan" to "মান্নান",
        "masud" to "মাসুদ",
        "masum" to "মাসুম",
        "mehedi" to "মেহেদী",
        "mehdi" to "মেহেদী",
        "miah" to "মিয়া",
        "mia" to "মিয়া",
        "mim" to "মিম",
        "mizan" to "মিজান",
        "mizanur" to "মিজানুর",
        "mokbul" to "মকবুল",
        "monir" to "মনির",
        "monirul" to "মনিরুল",
        "morshed" to "মোরশেদ",
        "mostafa" to "মোস্তফা",
        "mustafa" to "মোস্তফা",
        "motiur" to "মতিউর",
        "naim" to "নাঈম",
        "nayem" to "নাঈম",
        "nasir" to "নাসির",
        "nasrin" to "নাসরিন",
        "nazmul" to "নাজমুল",
        "naznin" to "নাজনীন",
        "noor" to "নূর",
        "nur" to "নূর",
        "nurul" to "নূরুল",
        "nusrat" to "নুসরাত",
        "omar" to "ওমর",
        "umar" to "ওমর",
        "parveen" to "পারভীন",
        "parvin" to "পারভীন",
        "paul" to "পাল",
        "pal" to "পাল",
        "rabbi" to "রাব্বি",
        "rafi" to "রাফি",
        "rafiq" to "রফিক",
        "rafiqul" to "রফিকুল",
        "rahaman" to "রহমান",
        "rahman" to "রহমান",
        "rahim" to "রহিম",
        "raisa" to "রাইসা",
        "rakib" to "রাকিব",
        "rana" to "রানা",
        "rashed" to "রাশেদ",
        "rashid" to "রশিদ",
        "rayhan" to "রায়হান",
        "raihan" to "রায়হান",
        "reza" to "রেজা",
        "riaz" to "রিয়াজ",
        "ripon" to "রিপন",
        "rokeya" to "রোকেয়া",
        "roy" to "রয়",
        "rubel" to "রুবেল",
        "ruhul" to "রুহুল",
        "saad" to "সাদ",
        "sad" to "সাদ",
        "sabbir" to "সাব্বির",
        "sadia" to "সাদিয়া",
        "sadiq" to "সাদিক",
        "saiful" to "সাইফুল",
        "sajib" to "সজীব",
        "sajeeb" to "সজীব",
        "sakib" to "সাকিব",
        "shakib" to "শাকিব",
        "salam" to "সালাম",
        "salma" to "সালমা",
        "salman" to "সালমান",
        "sarkar" to "সরকার",
        "sarker" to "সরকার",
        "sattar" to "সাত্তার",
        "sen" to "সেন",
        "shah" to "শাহ",
        "shahed" to "শাহেদ",
        "shahid" to "শহীদ",
        "shahidul" to "শহীদুল",
        "shahin" to "শাহীন",
        "shamim" to "শামীম",
        "shamsul" to "শামসুল",
        "shanto" to "শান্ত",
        "sharif" to "শরিফ",
        "shirin" to "শিরিন",
        "sohag" to "সোহাগ",
        "sohel" to "সোহেল",
        "sultana" to "সুলতানা",
        "sumaiya" to "সুমাইয়া",
        "sumaya" to "সুমাইয়া",
        "sumon" to "সুমন",
        "tanjila" to "তানজিলা",
        "tanzila" to "তানজিলা",
        "tanjina" to "তানজিনা",
        "tanvir" to "তানভীর",
        "tariq" to "তারিক",
        "tarek" to "তারেক",
        "tasnim" to "তাসনিম",
        "tauhid" to "তৌহিদ",
        "towhid" to "তৌহিদ",
        "uddin" to "উদ্দিন",
        "ullah" to "উল্লাহ",
        "yasin" to "ইয়াসিন",
        "yeasin" to "ইয়াসিন",
        "yusuf" to "ইউসুফ",
        "yousuf" to "ইউসুফ",
        "zahid" to "জাহিদ",
        "zakir" to "জাকির",
        "zaman" to "জামান",
    )

    private val BN_VOWELS = listOf(
        Triple("ia", "ইয়া", "িয়া"),
        Triple("ai", "আই", "াই"),
        Triple("ay", "আয়", "ায়"),
        Triple("au", "ঔ", "ৌ"),
        Triple("ou", "ঔ", "ৌ"),
        Triple("ei", "এই", "েই"),
        Triple("ey", "এই", "েই"),
        Triple("oi", "ঐ", "ৈ"),
        Triple("oy", "ঐ", "য়"),
        Triple("oo", "উ", "ু"),
        Triple("ee", "ঈ", "ী"),
        Triple("ea", "ই", "ি"),
        Triple("a", "আ", "া"),
        Triple("e", "এ", "ে"),
        Triple("i", "ই", "ি"),
        Triple("o", "ও", "ো"),
        Triple("u", "উ", "ু"),
    )

    private val BN_CONSONANTS = listOf(
        "chh" to "ছ",
        "sh" to "শ",
        "ch" to "চ",
        "kh" to "খ",
        "gh" to "ঘ",
        "jh" to "ঝ",
        "th" to "থ",
        "dh" to "ধ",
        "ph" to "ফ",
        "bh" to "ভ",
        "rh" to "ঢ়",
        "bb" to "ব্ব",
        "dd" to "দ্দ",
        "ll" to "ল্ল",
        "mm" to "ম্ম",
        "nn" to "ন্ন",
        "tt" to "ত্ত",
        "ss" to "স",
        "b" to "ব",
        "d" to "দ",
        "f" to "ফ",
        "g" to "গ",
        "h" to "হ",
        "j" to "জ",
        "k" to "ক",
        "l" to "ল",
        "m" to "ম",
        "n" to "ন",
        "p" to "প",
        "q" to "ক",
        "r" to "র",
        "s" to "স",
        "t" to "ত",
        "v" to "ভ",
        "w" to "ও",
        "x" to "ক্স",
        "z" to "জ",
    )

    private val HAS_BANGLA_RE = Regex("[\\u0980-\\u09FF]")
    private val WORD_SPLIT_RE = Regex("(\\s+|-)")
    private val ASCII_WORD_RE = Regex("^[A-Za-z.]+$")

    private fun transliterateWordBn(word: String): String {
        val clean = word.lowercase()
        val key = clean.trimEnd('.')
        if (key.isEmpty()) return word
        NAME_TOKEN_BN[key]?.let { return it }

        val out = StringBuilder()
        var i = 0
        var afterConsonant = false

        while (i < key.length) {
            val rest = key.substring(i)
            if (rest.startsWith("ng")) {
                val nextCh = key.getOrNull(i + 2)
                if (nextCh != null && nextCh in "aeiouy") {
                    out.append('ঙ')
                    afterConsonant = true
                } else {
                    out.append('ং')
                    afterConsonant = false
                }
                i += 2
                continue
            }
            if (rest[0] == 'c') {
                val next = rest.getOrNull(1)
                out.append(if (next != null && next in "eiy") 'স' else 'ক')
                afterConsonant = true
                i += 1
                continue
            }
            if (rest[0] == 'y') {
                out.append(
                    when {
                        i == 0 -> "ই"
                        afterConsonant -> "ি"
                        else -> "য়"
                    },
                )
                afterConsonant = false
                i += 1
                continue
            }
            val vMatch = BN_VOWELS.firstOrNull { rest.startsWith(it.first) }
            if (vMatch != null) {
                out.append(if (afterConsonant) vMatch.third else vMatch.second)
                afterConsonant = false
                i += vMatch.first.length
                continue
            }
            val cMatch = BN_CONSONANTS.firstOrNull { rest.startsWith(it.first) }
            if (cMatch != null) {
                out.append(cMatch.second)
                afterConsonant = true
                i += cMatch.first.length
                continue
            }
            out.append(key[i])
            afterConsonant = false
            i += 1
        }
        return out.toString()
    }

    /** Phonetic English -> Bangla transliterator for Bangladeshi student names. */
    fun transliterateNameToBn(name: String?): String {
        val raw = name?.trim().orEmpty()
        if (raw.isEmpty()) return ""
        if (HAS_BANGLA_RE.containsMatchIn(raw)) return raw
        val parts = WORD_SPLIT_RE.split(raw)
        val delims = WORD_SPLIT_RE.findAll(raw).map { it.value }.toList()
        val sb = StringBuilder()
        parts.forEachIndexed { idx, part ->
            sb.append(if (ASCII_WORD_RE.matches(part)) transliterateWordBn(part) else part)
            if (idx < delims.size) sb.append(delims[idx])
        }
        return sb.toString()
    }

    fun studentDisplayName(
        englishName: String?,
        explicitBn: String? = null,
        language: AppLang = _lang.value,
    ): String {
        val en = englishName?.trim().orEmpty()
        if (language == AppLang.EN) return en
        val stored = explicitBn?.trim().orEmpty()
        if (stored.isNotEmpty()) return stored
        return transliterateNameToBn(en)
    }
}
