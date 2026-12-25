package io.github.ocpabdurrahim.schooltrack.data

/**
 * Moving a class up at the end of the year.
 *
 * When the final exam of a class is published, the merit list decides the
 * roll numbers of the SAME children in the next class: first in merit becomes
 * roll 1, second becomes roll 2, and so on. Class Ten has no next class --
 * its Test is the last exam the school sets -- so those students are archived
 * instead.
 *
 * NOTHING HERE WRITES ANYTHING. It works out a plan: who goes up, to what
 * roll, who stays, who is archived. Promotion rewrites every child's class
 * and roll number, and that is not a thing to do as a side effect of pressing
 * Publish.
 *
 * What makes it safe to do at all: a result row stores the classId and rollNo
 * the student had WHEN THE MARKS WERE ENTERED, so moving them cannot rewrite
 * their history.
 *
 * The twin of web/src/data/promotion.ts.
 */

/** A student as the promotion screen needs them, with their final result. */
data class Candidate(
    val studentId: String,
    val fullName: String,
    val rollNo: Int,
    /** null when a compulsory subject has no mark yet: they cannot be ranked. */
    val gpa: Double? = null,
    /** Marks obtained across the counted subjects, the tie-break below GPA. */
    val total: Double? = null,
    /** Compulsory subjects failed. Non-empty means the exam was failed. */
    val failed: List<String> = emptyList(),
    val incomplete: Boolean = false,
    /** Optional Merit list fields used for tie-breaks, display, and filtering. */
    val groupName: String? = null,
    val letter: String = "—",
    val meritGpa: Double? = null,
    val meritTotal: Double? = null,
    val failedCount: Int? = null,
    val firstPaper: Double? = null,
    val meritPosition: Int? = null,
    val absentFromExam: Boolean = false,
)

enum class Standing { PASSED, FAILED, INCOMPLETE }

/**
 * How a candidate stands, in one word.
 *
 * Incomplete is kept apart from failed on purpose. "Nobody has entered the
 * Chemistry mark yet" and "this child failed Chemistry" look the same on a
 * sheet with a blank in it, and they are not the same at all.
 */
fun standing(c: Candidate): Standing = when {
    c.incomplete || c.gpa == null -> Standing.INCOMPLETE
    c.failed.isNotEmpty() -> Standing.FAILED
    else -> Standing.PASSED
}

/**
 * The merit order: best first.
 *
 * Passing students sit above non-passing ones; within each tier, order matches
 * the Merit list chain: GPA -> fewer subjects failed -> total marks -> first
 * paper marks -> roll number.
 */
fun meritOrder(candidates: List<Candidate>): List<Candidate> =
    candidates.sortedWith(
        compareBy<Candidate> { standing(it).ordinal }
            .thenByDescending { it.gpa ?: it.meritGpa ?: -1.0 }
            .thenBy { it.failedCount ?: it.failed.size }
            .thenByDescending { it.meritTotal ?: it.total ?: -1.0 }
            .thenByDescending { it.firstPaper ?: -1.0 }
            .thenBy { it.rollNo },
    )

enum class What { UP, STAYS, ARCHIVED, APPENDED }

data class Occupant(
    val studentId: String,
    val rollNo: Int,
    val fullName: String,
)

/** What happens to one student when the class moves up. */
data class Move(
    val studentId: String,
    val fullName: String,
    val fromRoll: Int,
    val standing: Standing,
    /** Where they are going: the next class, or null when archived. */
    val toClassId: String?,
    /** Their new roll, or null when they stay put or are archived. */
    val toRoll: Int?,
    val what: What,
    val archiveStatus: String? = null,
)

data class Plan(
    val moves: List<Move> = emptyList(),
    /** Said plainly when the plan cannot be carried out at all. */
    val problem: String = "",
    /** Worth seeing before pressing the button, but not a reason to stop. */
    val warnings: List<String> = emptyList(),
)

/**
 * Who goes where, and with what roll number.
 *
 * Only the students actually going up are numbered, in merit order, from 1.
 * A student held back keeps the class and roll they have: they are sitting
 * the same year again, in the same seat.
 */
fun promotionPlan(
    fromClassId: String,
    toClassId: String?,
    candidates: List<Candidate>,
    alreadyThere: Int = 0,
    takeAnyway: Set<String> = emptySet(),
    remainingInTarget: List<Occupant> = emptyList(),
    appendRemaining: Boolean = false,
    holdBack: Set<String> = emptySet(),
    setPending: Set<String> = emptySet(),
): Plan {
    if (fromClassId.isBlank()) {
        return Plan(problem = "No class was chosen to move up.")
    }
    if (candidates.isEmpty()) {
        return Plan(problem = "That class has no students on the roll.")
    }

    val archiving = toClassId == null
    val occupantCount = maxOf(alreadyThere, remainingInTarget.size)
    if (!archiving && occupantCount > 0 && !appendRemaining) {
        return Plan(
            problem = "The next class already has $occupantCount student(s) on its " +
                "roll, so new roll numbers would collide with theirs. Move or " +
                "archive them first.",
        )
    }

    val ranked = meritOrder(candidates)
    val going = ranked.filter {
        it.studentId !in holdBack &&
            it.studentId !in setPending &&
            (standing(it) == Standing.PASSED || it.studentId in takeAnyway)
    }.toSet()

    val warnings = mutableListOf<String>()
    val pendingArchived = ranked.count { it !in going && it.studentId in setPending }
    val held = ranked.size - going.size - pendingArchived
    if (held > 0) {
        warnings.add(
            "$held student(s) are staying down: they keep their class and roll " +
                "number and will sit the year again.",
        )
    }
    if (pendingArchived > 0) {
        warnings.add(
            "$pendingArchived student(s) are set to Pending (archived off active registers, " +
                "marks and fee lists while keeping all past records).",
        )
    }
    val unranked = going.count { standing(it) != Standing.PASSED }
    if (unranked > 0) {
        warnings.add(
            "$unranked student(s) are going up without a passing result, so they " +
                "are placed at the bottom of the merit list.",
        )
    }

    var next = 0
    val moves = ranked.map { c ->
        when {
            c !in going && c.studentId in setPending -> Move(
                c.studentId, c.fullName, c.rollNo, standing(c),
                toClassId = null, toRoll = null, what = What.ARCHIVED, archiveStatus = "Pending",
            )
            c !in going -> Move(
                c.studentId, c.fullName, c.rollNo, standing(c),
                toClassId = fromClassId, toRoll = null, what = What.STAYS,
            )
            archiving -> Move(
                c.studentId, c.fullName, c.rollNo, standing(c),
                toClassId = null, toRoll = null, what = What.ARCHIVED,
            )
            else -> {
                next += 1
                Move(
                    c.studentId, c.fullName, c.rollNo, standing(c),
                    toClassId = toClassId, toRoll = next, what = What.UP,
                )
            }
        }
    }.toMutableList()

    if (!archiving && appendRemaining && remainingInTarget.isNotEmpty()) {
        val sortedRemaining = remainingInTarget.sortedWith(
            compareBy<Occupant> { it.rollNo }.thenBy { it.fullName },
        )
        val startRoll = next + 1
        for (r in sortedRemaining) {
            next += 1
            moves += Move(
                studentId = r.studentId,
                fullName = r.fullName,
                fromRoll = r.rollNo,
                standing = Standing.PASSED,
                toClassId = toClassId,
                toRoll = next,
                what = What.APPENDED,
            )
        }
        warnings.add(
            "${sortedRemaining.size} remaining student(s) in the destination class " +
                "will be appended after the new students (rolls $startRoll–$next).",
        )
    }

    return Plan(moves = moves, warnings = warnings)
}

data class RollPlan(
    val moves: List<Move>,
    val problem: String = "",
)

/**
 * Applies user-entered roll number overrides on promoted (`UP`) or appended
 * (`APPENDED`) moves and checks for invalid or colliding destination rolls.
 */
fun withCustomRolls(
    moves: List<Move>,
    overrides: Map<String, Int?>,
): RollPlan {
    val updated = moves.map { m ->
        if (m.what == What.UP && overrides.containsKey(m.studentId)) {
            m.copy(toRoll = overrides[m.studentId])
        } else {
            m
        }
    }.toMutableList()

    val maxUpRoll = updated
        .filter { it.what == What.UP && it.toRoll != null }
        .maxOfOrNull { it.toRoll ?: 0 } ?: 0
    var nextAppended = maxUpRoll
    for (i in updated.indices) {
        val m = updated[i]
        if (m.what != What.APPENDED) continue
        if (overrides.containsKey(m.studentId)) {
            updated[i] = m.copy(toRoll = overrides[m.studentId])
        } else {
            nextAppended += 1
            updated[i] = m.copy(toRoll = nextAppended)
        }
    }

    val seenRoll = mutableMapOf<Int, String>()
    for (m in updated) {
        if (m.what != What.UP && m.what != What.APPENDED) continue
        val roll = m.toRoll
        if (roll == null || roll < 1) {
            return RollPlan(
                moves = updated,
                problem = "Enter a valid roll number (1 or higher) for ${m.fullName}.",
            )
        }
        val prev = seenRoll[roll]
        if (prev != null) {
            return RollPlan(
                moves = updated,
                problem = "New roll $roll is assigned to both $prev and ${m.fullName}. Make every new roll unique.",
            )
        }
        seenRoll[roll] = m.fullName
    }

    return RollPlan(moves = updated)
}

enum class PromotionSort { NEW_ROLL, ROLL }

/**
 * Orders promotion plan rows either by New roll (promoted students 1..K in
 * Merit list order, appended target-class remaining students K+1.., then stays)
 * or by current roll number.
 * The twin of sortMoves() in web/src/data/promotion.ts.
 */
fun sortMoves(moves: List<Move>, sortBy: PromotionSort): List<Move> {
    if (sortBy == PromotionSort.ROLL) {
        return moves.sortedWith(
            compareBy<Move> { if (it.what == What.APPENDED) 1 else 0 }
                .thenBy { it.fromRoll },
        )
    }
    return moves.withIndex()
        .sortedWith(
            compareBy<IndexedValue<Move>> {
                when (it.value.what) {
                    What.STAYS -> 2
                    What.APPENDED -> 1
                    else -> 0
                }
            }
                .thenBy { it.value.toRoll ?: Int.MAX_VALUE }
                .thenBy { it.index },
        )
        .map { it.value }
}

/**
 * The class above this one, by the NUMBER in its name.
 *
 * Read from the number rather than from the order the classes happen to be
 * stored in: "Class 10" sorts before "Class 6" as text, and a school that
 * adds a class later should not have its promotions quietly rewired.
 *
 * Null when there is nothing above -- which is the signal to archive.
 */
fun classNumberOf(className: String): Int? {
    val words = mapOf("six" to 6, "seven" to 7, "eight" to 8, "nine" to 9, "ten" to 10)
    val text = className.lowercase()
    for ((word, n) in words) {
        if (Regex("\\b$word\\b").containsMatchIn(text)) return n
    }
    return Regex("\\d+").find(text)?.value?.toIntOrNull()
}

data class ClassAbove(val classId: String, val className: String, val section: String = "")

fun nextClassAbove(here: ClassAbove, classes: List<ClassAbove>): ClassAbove? {
    val n = classNumberOf(here.className) ?: return null
    return classes
        .filter { classNumberOf(it.className) == n + 1 }
        // Same section where there is one, so 9-A goes to 10-A not 10-B.
        .sortedByDescending { it.section == here.section }
        .firstOrNull()
}

/**
 * The class directly below this one, matching section when present.
 * Returns null when there is no lower numbered class.
 */
fun nextClassBelow(here: ClassAbove, classes: List<ClassAbove>): ClassAbove? {
    val n = classNumberOf(here.className) ?: return null
    return classes
        .filter { classNumberOf(it.className) == n - 1 }
        .sortedByDescending { it.section == here.section }
        .firstOrNull()
}

/** Next unused roll number after everyone currently sitting in a class. */
fun nextFreeRoll(students: List<StudentDetail>): Int =
    (students.maxOfOrNull { it.rollNo.toInt() } ?: 0) + 1

enum class PendingDecision { KEEP, PROMOTE, SAME_CLASS }

data class PendingMove(
    val studentId: String,
    val fullName: String,
    val fromRoll: Int,
    val action: PendingDecision,
    val toClassId: String?,
    val toRoll: Int?,
)

data class PendingPlan(
    val moves: List<PendingMove> = emptyList(),
    val problem: String = "",
)

fun pendingResolutionPlan(
    fromClassId: String,
    toClassId: String?,
    pendingStudents: List<StudentDetail>,
    sameClassOccupants: List<Occupant> = emptyList(),
    nextClassOccupants: List<Occupant> = emptyList(),
    actions: Map<String, PendingDecision> = emptyMap(),
    customRolls: Map<String, Int?> = emptyMap(),
): PendingPlan {
    val sorted = pendingStudents.sortedWith(
        compareBy<StudentDetail> { it.rollNo }.thenBy { it.fullName },
    )
    val sameOccupantByRoll = sameClassOccupants.associate { it.rollNo to it.fullName }
    val nextOccupantByRoll = nextClassOccupants.associate { it.rollNo to it.fullName }

    val sameReserved = sameClassOccupants.mapTo(mutableSetOf()) { it.rollNo }
    val nextReserved = nextClassOccupants.mapTo(mutableSetOf()) { it.rollNo }
    for (s in sorted) {
        val act = actions[s.studentId] ?: PendingDecision.KEEP
        val over = customRolls[s.studentId]
        if (over != null && over >= 1) {
            if (act == PendingDecision.SAME_CLASS) sameReserved += over
            else if (act == PendingDecision.PROMOTE) nextReserved += over
        }
    }

    var sameNext = (sameClassOccupants.maxOfOrNull { it.rollNo } ?: 0) + 1
    var nextNext = (nextClassOccupants.maxOfOrNull { it.rollNo } ?: 0) + 1
    fun takeNextRoll(start: Int, used: MutableSet<Int>): Int {
        var n = start
        while (n in used) n += 1
        used += n
        return n
    }

    val moves = sorted.map { s ->
        val action = actions[s.studentId] ?: PendingDecision.KEEP
        when (action) {
            PendingDecision.KEEP -> PendingMove(
                s.studentId, s.fullName, s.rollNo.toInt(), action, null, null,
            )
            PendingDecision.PROMOTE -> {
                val hasCustom = customRolls.containsKey(s.studentId)
                val roll = if (hasCustom) {
                    customRolls[s.studentId]
                } else {
                    val assigned = takeNextRoll(nextNext, nextReserved)
                    nextNext = assigned + 1
                    assigned
                }
                PendingMove(s.studentId, s.fullName, s.rollNo.toInt(), action, toClassId, roll)
            }
            PendingDecision.SAME_CLASS -> {
                val hasCustom = customRolls.containsKey(s.studentId)
                val roll = if (hasCustom) {
                    customRolls[s.studentId]
                } else {
                    val assigned = takeNextRoll(sameNext, sameReserved)
                    sameNext = assigned + 1
                    assigned
                }
                PendingMove(s.studentId, s.fullName, s.rollNo.toInt(), action, fromClassId, roll)
            }
        }
    }

    val seenByClass = mutableMapOf<String, MutableMap<Int, String>>()
    for (m in moves) {
        if (m.action == PendingDecision.KEEP) continue
        if (m.action == PendingDecision.PROMOTE && m.toClassId.isNullOrBlank()) {
            return PendingPlan(
                moves,
                "There is no higher class above this section to promote ${m.fullName} into.",
            )
        }
        val cls = m.toClassId
        val roll = m.toRoll
        if (cls.isNullOrBlank() || roll == null || roll < 1) {
            return PendingPlan(moves, "Enter a valid roll number (1 or higher) for ${m.fullName}.")
        }
        val occMap = if (m.action == PendingDecision.PROMOTE) nextOccupantByRoll else sameOccupantByRoll
        val activeHolder = occMap[roll]
        if (activeHolder != null) {
            return PendingPlan(
                moves,
                "Roll $roll is already taken by $activeHolder. Choose a different roll for ${m.fullName}.",
            )
        }
        val classSeen = seenByClass.getOrPut(cls) { mutableMapOf() }
        val prev = classSeen[roll]
        if (prev != null) {
            return PendingPlan(
                moves,
                "New roll $roll is assigned to both $prev and ${m.fullName}. Make every new roll unique.",
            )
        }
        classSeen[roll] = m.fullName
    }

    return PendingPlan(moves)
}
