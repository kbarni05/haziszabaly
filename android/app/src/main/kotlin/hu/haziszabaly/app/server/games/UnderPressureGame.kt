package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.EstimationQuestion
import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.random.Random

class UnderPressureGame(
    content: GameContent,
    options: JSONObject,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "under-pressure",
            title = "Nyomás alatt",
            subtitle = "Belső óra, idegharc és becslés",
            tagline = "Hat pörgős, valós idejű minijáték, ahol a reflexed, az idegeid és a megérzésed dönt.",
            minPlayers = 2,
            maxPlayers = 10,
            recommended = "2–10 fő",
            accent = "ochre",
            shotsRule = "Idegharcban aki eldurran, iszik 1 felest! Belső órában és becslésben az utolsó helyezett iszik egy kortyot!",
            rules = listOf(
                "Belső óra: Indítsd el a stoppert, ami 2 mp után eltűnik — állítsd meg vakon a célidőnél!",
                "Idegharc: Valós időben nő a nyeremény a telefonodon. Szállj ki, mielőtt eldurran!",
                "Sacc és duplázás: Meglepő tények villámbecslése — duplázhatsz, ha bízol a megérzésedben."
            )
        )
        private val MODE_SCHEDULE = listOf("clock", "nerve", "estimate", "clock", "nerve", "estimate")
    }

    private data class Cashout(val pts: Int, val ms: Long)
    private data class Estimate(val value: Int, val doubled: Boolean)

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var nerveTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val totalRounds = options.optInt("rounds", 6).coerceIn(3, 6)
    private val questionDeck = content.estimationQuestions.shuffled()
    private val clockDeck = content.clockTargetsMs.shuffled()
    private val nerveDeck = content.nerveLabels.shuffled()

    private var qPtr = 0
    private var cPtr = 0
    private var nPtr = 0

    private var round = 0
    private var mode = "clock"
    private var phase = "active"

    // Clock
    private var targetMs = 7000L
    private val clockStarts = mutableMapOf<String, Long>()
    private val clockResults = mutableMapOf<String, Long>()

    // Nerve
    private var nerveLabel = ""
    private var nerveStartedAt = 0L
    private var nerveSnapMs = 5000L
    private var nerveCurrentPts = 1
    private var nerveProgress = 0
    private var nerveSnapped = false
    private val nerveCashouts = mutableMapOf<String, Cashout>()

    // Estimate
    private var question: EstimationQuestion? = null
    private val estimates = mutableMapOf<String, Estimate>()

    private var lastSummary: JSONObject? = null

    init {
        startRound()
    }

    private fun clearTimers() {
        timerTask?.cancel(false)
        timerTask = null
        nerveTask?.cancel(false)
        nerveTask = null
        phaseDeadline = null
    }

    private fun setTimer(ms: Long, block: () -> Unit) {
        clearTimers()
        phaseDeadline = System.currentTimeMillis() + ms
        timerTask = scheduler.schedule({
            helpers.withLock {
                timerTask = null
                phaseDeadline = null
                block()
            }
        }, ms, TimeUnit.MILLISECONDS)
    }

    private fun activePlayers() = helpers.getPlayers().filter { it.connected }

    private fun startRound() {
        clearTimers()
        round += 1
        mode = MODE_SCHEDULE[(round - 1) % MODE_SCHEDULE.size]
        phase = "active"
        lastSummary = null

        when (mode) {
            "clock" -> {
                targetMs = clockDeck[cPtr++ % clockDeck.size]
                clockStarts.clear()
                clockResults.clear()
                setTimer(28_000L) { resolveClock() }
                helpers.broadcast()
            }
            "nerve" -> {
                nerveLabel = nerveDeck[nPtr++ % nerveDeck.size]
                nerveStartedAt = System.currentTimeMillis()
                nerveSnapMs = 2800L + Random.nextLong(7000L)
                nerveCurrentPts = 1
                nerveProgress = 0
                nerveSnapped = false
                nerveCashouts.clear()

                nerveTask = scheduler.scheduleAtFixedRate({
                    helpers.withLock {
                        if (phase != "active" || mode != "nerve") return@withLock
                        val elapsed = System.currentTimeMillis() - nerveStartedAt
                        if (elapsed >= nerveSnapMs) {
                            nerveSnapped = true
                            resolveNerve()
                            return@withLock
                        }
                        nerveCurrentPts = min(7, 1 + (elapsed / 1250L).toInt())
                        nerveProgress = min(99, ((elapsed * 100L) / 10_000L).toInt())
                        helpers.broadcast()
                    }
                }, 150L, 150L, TimeUnit.MILLISECONDS)
                helpers.broadcast()
            }
            "estimate" -> {
                question = questionDeck[qPtr++ % questionDeck.size]
                estimates.clear()
                setTimer(30_000L) { resolveEstimate() }
                helpers.broadcast()
            }
        }
    }

    private fun resolveClock() {
        if (phase != "active" || mode != "clock") return
        clearTimers()
        val players = helpers.getPlayers()
        val scoreDeltas = mutableMapOf<String, Int>()
        for (p in players) scoreDeltas[p.id] = 0

        data class ClockRow(val playerId: String, val elapsedMs: Long?, val diffMs: Long?)
        val now = System.currentTimeMillis()
        val rows = players.map { p ->
            val elapsed = clockResults[p.id] ?: clockStarts[p.id]?.let { now - it }
            val diff = elapsed?.let { abs(it - targetMs) }
            ClockRow(p.id, elapsed, diff)
        }

        val valid = rows.filter { it.diffMs != null }.sortedBy { it.diffMs!! }
        if (valid.isNotEmpty()) {
            val bestDiff = valid[0].diffMs!!
            for (r in valid) {
                if (r.diffMs == bestDiff) {
                    scoreDeltas[r.playerId] = (scoreDeltas[r.playerId] ?: 0) + 4
                    if (r.diffMs <= 250L) scoreDeltas[r.playerId] = (scoreDeltas[r.playerId] ?: 0) + 1
                }
            }
            if (valid.size >= 3) {
                val second = valid.find { it.diffMs!! > bestDiff }
                if (second != null) {
                    for (r in valid) {
                        if (r.diffMs == second.diffMs) {
                            scoreDeltas[r.playerId] = (scoreDeltas[r.playerId] ?: 0) + 2
                        }
                    }
                }
            }
            for (r in valid) {
                if (r.diffMs!! <= 600L && (scoreDeltas[r.playerId] ?: 0) == 0) {
                    scoreDeltas[r.playerId] = 1
                }
            }
        }

        for ((pid, pts) in scoreDeltas) if (pts > 0) helpers.addScore(pid, pts)

        val rowsArr = JSONArray()
        for (r in rows.sortedBy { it.diffMs ?: Long.MAX_VALUE }) {
            rowsArr.put(JSONObject().apply {
                put("playerId", r.playerId)
                put("elapsedMs", r.elapsedMs ?: JSONObject.NULL)
                put("diffMs", r.diffMs ?: JSONObject.NULL)
                put("pts", scoreDeltas[r.playerId] ?: 0)
            })
        }
        val deltasObj = JSONObject()
        for ((pid, pts) in scoreDeltas) deltasObj.put(pid, pts)

        lastSummary = JSONObject().apply {
            put("mode", "clock")
            put("targetMs", targetMs)
            put("rows", rowsArr)
            put("scoreDeltas", deltasObj)
        }
        phase = "round_result"
        helpers.broadcast()
    }

    private fun resolveNerve() {
        if (phase != "active" || mode != "nerve") return
        clearTimers()
        val players = helpers.getPlayers()
        val scoreDeltas = mutableMapOf<String, Int>()
        data class NerveRow(val playerId: String, val cashedOut: Boolean, val pts: Int, val ms: Long?)
        val rows = mutableListOf<NerveRow>()

        for (p in players) {
            val cash = nerveCashouts[p.id]
            if (cash != null) {
                scoreDeltas[p.id] = cash.pts
                helpers.addScore(p.id, cash.pts)
                rows.add(NerveRow(p.id, true, cash.pts, cash.ms))
            } else {
                scoreDeltas[p.id] = 0
                rows.add(NerveRow(p.id, false, 0, null))
            }
        }
        rows.sortWith(compareByDescending<NerveRow> { it.pts }.thenByDescending { it.ms ?: 0L })

        val rowsArr = JSONArray()
        for (r in rows) {
            rowsArr.put(JSONObject().apply {
                put("playerId", r.playerId)
                put("cashedOut", r.cashedOut)
                put("pts", r.pts)
                put("ms", r.ms ?: JSONObject.NULL)
            })
        }
        val deltasObj = JSONObject()
        for ((pid, pts) in scoreDeltas) deltasObj.put(pid, pts)

        lastSummary = JSONObject().apply {
            put("mode", "nerve")
            put("snappedAtMs", nerveSnapMs)
            put("snapped", nerveSnapped)
            put("maxReachedPts", nerveCurrentPts)
            put("rows", rowsArr)
            put("scoreDeltas", deltasObj)
        }
        phase = "round_result"
        helpers.broadcast()
    }

    private fun resolveEstimate() {
        if (phase != "active" || mode != "estimate") return
        clearTimers()
        val q = question ?: return
        val players = helpers.getPlayers()
        val scoreDeltas = mutableMapOf<String, Int>()
        for (p in players) scoreDeltas[p.id] = 0

        data class EstRow(val playerId: String, val value: Int?, val doubled: Boolean, val diff: Int?)
        val rows = players.map { p ->
            val e = estimates[p.id]
            if (e == null) EstRow(p.id, null, false, null)
            else EstRow(p.id, e.value, e.doubled, abs(e.value - q.answer))
        }

        val valid = rows.filter { it.diff != null }.sortedBy { it.diff!! }
        val winners = mutableSetOf<String>()
        val seconds = mutableSetOf<String>()
        if (valid.isNotEmpty()) {
            val best = valid[0].diff!!
            for (r in valid) if (r.diff == best) winners.add(r.playerId)
            if (valid.size >= 3) {
                val sec = valid.find { it.diff!! > best }
                if (sec != null) for (r in valid) if (r.diff == sec.diff) seconds.add(r.playerId)
            }
        }

        for (r in valid) {
            val pts = when {
                r.playerId in winners -> if (r.doubled) 6 else 3
                r.playerId in seconds -> if (r.doubled) 2 else 1
                r.doubled -> -1
                else -> 0
            }
            scoreDeltas[r.playerId] = pts
            helpers.addScore(r.playerId, pts)
        }

        val rowsArr = JSONArray()
        for (r in rows.sortedBy { it.diff ?: Int.MAX_VALUE }) {
            rowsArr.put(JSONObject().apply {
                put("playerId", r.playerId)
                put("value", r.value ?: JSONObject.NULL)
                put("doubled", r.doubled)
                put("diff", r.diff ?: JSONObject.NULL)
                put("pts", scoreDeltas[r.playerId] ?: 0)
            })
        }
        val deltasObj = JSONObject()
        for ((pid, pts) in scoreDeltas) deltasObj.put(pid, pts)
        val qObj = JSONObject().apply {
            put("q", q.q)
            put("answer", q.answer)
            put("unit", q.unit)
            put("note", q.note)
        }

        lastSummary = JSONObject().apply {
            put("mode", "estimate")
            put("question", qObj)
            put("rows", rowsArr)
            put("scoreDeltas", deltasObj)
        }
        phase = "round_result"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val players = helpers.getPlayers()
        val me = players.find { it.id == playerId } ?: return ActionResult(false)

        if (phase == "active" && mode == "clock") {
            if (action == "clock_start") {
                if (playerId in clockStarts || playerId in clockResults) return ActionResult(false)
                clockStarts[playerId] = System.currentTimeMillis()
                helpers.broadcast()
                return ActionResult(true)
            }
            if (action == "clock_stop") {
                val started = clockStarts[playerId] ?: return ActionResult(false)
                if (playerId in clockResults) return ActionResult(false)
                clockResults[playerId] = System.currentTimeMillis() - started
                if (activePlayers().all { it.id in clockResults }) resolveClock() else helpers.broadcast()
                return ActionResult(true)
            }
        }

        if (phase == "active" && mode == "nerve" && action == "nerve_cashout") {
            if (playerId in nerveCashouts) return ActionResult(false)
            val elapsed = System.currentTimeMillis() - nerveStartedAt
            if (elapsed >= nerveSnapMs) {
                nerveSnapped = true
                resolveNerve()
                return ActionResult(true)
            }
            nerveCashouts[playerId] = Cashout(nerveCurrentPts, elapsed)
            if (activePlayers().all { it.id in nerveCashouts }) resolveNerve() else helpers.broadcast()
            return ActionResult(true)
        }

        if (phase == "active" && mode == "estimate" && action == "submit_estimate") {
            val raw = payload.optString("value", "").replace(',', '.').trim()
            val num = raw.toDoubleOrNull()
            if (raw.isEmpty() || num == null || !num.isFinite() || num < 0 || num > 1_000_000) {
                return ActionResult(false, "Adj meg egy érvényes számot!")
            }
            estimates[playerId] = Estimate(num.roundToInt(), payload.optBoolean("doubled", false))
            if (activePlayers().all { it.id in estimates }) resolveEstimate() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "force_next" && me.isHost && phase == "active") {
            when (mode) {
                "clock" -> resolveClock()
                "nerve" -> resolveNerve()
                "estimate" -> resolveEstimate()
            }
            return ActionResult(true)
        }

        if (action == "next_round" && phase == "round_result" && me.isHost) {
            if (round >= totalRounds) {
                phase = "game_over"
                helpers.broadcast()
            } else {
                startRound()
            }
            return ActionResult(true)
        }

        return ActionResult(false)
    }

    private fun commonView(): JSONObject {
        return JSONObject().apply {
            put("round", round)
            put("totalRounds", totalRounds)
            put("mode", mode)
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("targetMs", if (mode == "clock") targetMs else JSONObject.NULL)
            put("clockFinishedCount", clockResults.size)
            put("nerveLabel", if (mode == "nerve") nerveLabel else JSONObject.NULL)
            put("nerveCurrentPts", if (mode == "nerve") nerveCurrentPts else JSONObject.NULL)
            put("nerveProgress", if (mode == "nerve") nerveProgress else 0)
            put("nerveCashedIds", if (mode == "nerve") JSONArray(nerveCashouts.keys.toList()) else JSONArray())
            put("questionText", if (mode == "estimate") question?.q ?: JSONObject.NULL else JSONObject.NULL)
            put("questionUnit", if (mode == "estimate") question?.unit ?: JSONObject.NULL else JSONObject.NULL)
            put("estimateCount", estimates.size)
            put("summary", if (phase == "round_result") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val myCash = nerveCashouts[playerId]?.let {
            JSONObject().put("pts", it.pts).put("ms", it.ms)
        }
        val myEst = estimates[playerId]?.let {
            JSONObject().put("value", it.value).put("doubled", it.doubled)
        }
        return commonView().apply {
            put("myClockStartedAt", clockStarts[playerId] ?: JSONObject.NULL)
            put("myClockResultMs", clockResults[playerId] ?: JSONObject.NULL)
            put("myNerveCashout", myCash ?: JSONObject.NULL)
            put("myEstimate", myEst ?: JSONObject.NULL)
        }
    }

    override fun getHostView(): JSONObject = commonView()

    override fun cleanup() {
        clearTimers()
        scheduler.shutdownNow()
    }
}
