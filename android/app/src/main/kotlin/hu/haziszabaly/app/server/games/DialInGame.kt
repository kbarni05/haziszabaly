package hu.haziszabaly.app.server.games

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

class DialInGame(
    private val content: GameContent,
    options: JSONObject,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "dial-in",
            title = "Ráhangoló",
            subtitle = "Spektrum és asszociáció",
            tagline = "Egyetlen nyom, egy rejtett frekvencia — lássuk, mennyire jártok egy hullámhosszon.",
            minPlayers = 2,
            maxPlayers = 10,
            recommended = "2–10 fő",
            accent = "cobalt",
            shotsRule = "Aki a körben teljesen mellélő (0 pont), iszik 1 kortyot! Aki telitalálatot (+4 p) szerez, kioszthat egy felest!",
            rules = listOf(
                "Minden körben egy Rádiós látja a célzónát a két véglet közötti tárcsán.",
                "A Rádiós ad egy szellemes nyomot, ami szerinte pont oda esik a skálán.",
                "Mindenki más eltekeri a saját tárcsáját — majd egyszerre lebben fel a függöny!"
            )
        )
    }

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val initialActive = helpers.getPlayers().filter { it.connected }.size
    private val defaultRounds = if (initialActive <= 3) (initialActive * 2).coerceAtLeast(2) else min(initialActive, 8)
    private val totalRounds = options.optInt("rounds", defaultRounds).coerceIn(2, 10)

    private val usedIndices = mutableSetOf<Int>()
    private var broadcasterPointer = 0

    private var round = 0
    private var phase = "clue"
    private var broadcasterId = ""
    private var spectrum = "" to ""
    private var target = 50
    private var clue = ""
    private val guesses = mutableMapOf<String, Int>()
    private var lastSummary: JSONObject? = null

    init {
        startRound()
    }

    private fun clearTimer() {
        timerTask?.cancel(false)
        timerTask = null
        phaseDeadline = null
    }

    private fun setTimer(ms: Long, block: () -> Unit) {
        clearTimer()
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

    private fun pickSpectrum(): Pair<String, String> {
        val total = content.dialInSpectrums.size
        if (usedIndices.size >= total) usedIndices.clear()
        val avail = (0 until total).filter { it !in usedIndices }
        val idx = avail.random()
        usedIndices.add(idx)
        return content.dialInSpectrums[idx]
    }

    private fun startRound() {
        round += 1
        val alive = activePlayers()
        val broadcaster = alive[broadcasterPointer % alive.size]
        broadcasterPointer += 1

        broadcasterId = broadcaster.id
        spectrum = pickSpectrum()
        target = 12 + Random.nextInt(77)
        clue = ""
        guesses.clear()
        lastSummary = null
        phase = "clue"

        setTimer(55_000L) {
            if (clue.isEmpty()) clue = "(Csend az éterben)"
            beginTune()
        }
        helpers.broadcast()
    }

    private fun beginTune() {
        if (phase != "clue") return
        phase = "tune"
        setTimer(45_000L) { revealRound() }
        helpers.broadcast()
    }

    private fun scoreForDiff(diff: Int): Pair<Int, String> = when {
        diff <= 4 -> 4 to "Telitalálat"
        diff <= 10 -> 3 to "Hajszál híján"
        diff <= 17 -> 2 to "Zónában"
        else -> 0 to "Mellément"
    }

    private fun revealRound() {
        if (phase != "tune") return
        clearTimer()

        val players = helpers.getPlayers()
        val scoreDeltas = mutableMapOf<String, Int>()
        for (p in players) scoreDeltas[p.id] = 0

        data class Row(val playerId: String, val value: Int?, val diff: Int?, val pts: Int, val tier: String)
        val rows = mutableListOf<Row>()
        var sumPts = 0
        var guessers = 0

        for (p in players) {
            if (p.id == broadcasterId) continue
            guessers += 1
            val v = guesses[p.id]
            if (v == null) {
                rows.add(Row(p.id, null, null, 0, "Nem tippelt"))
            } else {
                val diff = abs(v - target)
                val (pts, tier) = scoreForDiff(diff)
                scoreDeltas[p.id] = pts
                sumPts += pts
                rows.add(Row(p.id, v, diff, pts, tier))
            }
        }

        val broadcasterPts = if (guessers > 0) min(4, (sumPts.toDouble() / guessers).roundToInt()) else 0
        scoreDeltas[broadcasterId] = broadcasterPts

        for ((pid, pts) in scoreDeltas) {
            if (pts > 0) helpers.addScore(pid, pts)
        }

        rows.sortBy { it.diff ?: 999 }
        val resultsArr = JSONArray()
        for (r in rows) {
            resultsArr.put(JSONObject().apply {
                put("playerId", r.playerId)
                put("value", r.value ?: JSONObject.NULL)
                put("diff", r.diff ?: JSONObject.NULL)
                put("pts", r.pts)
                put("tier", r.tier)
            })
        }
        val deltasObj = JSONObject()
        for ((pid, pts) in scoreDeltas) deltasObj.put(pid, pts)

        lastSummary = JSONObject().apply {
            put("target", target)
            put("broadcasterId", broadcasterId)
            put("broadcasterPts", broadcasterPts)
            put("results", resultsArr)
            put("scoreDeltas", deltasObj)
        }
        phase = "reveal"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val players = helpers.getPlayers()
        val me = players.find { it.id == playerId } ?: return ActionResult(false)

        if (action == "submit_clue" && phase == "clue") {
            if (playerId != broadcasterId) return ActionResult(false, "Csak a Rádiós adhat nyomot.")
            val text = payload.optString("clue", "").trim().replace(Regex("\\s+"), " ").take(64)
            if (text.isEmpty()) return ActionResult(false, "Írj be egy nyomot az adáshoz!")
            clue = text
            clearTimer()
            beginTune()
            return ActionResult(true)
        }

        if (action == "submit_guess" && phase == "tune") {
            if (playerId == broadcasterId) return ActionResult(false, "A Rádiós ebben a körben nem tippel.")
            val value = payload.optDouble("value", -1.0).roundToInt()
            if (value !in 0..100) return ActionResult(false, "Érvénytelen pozíció a tárcsán.")
            guesses[playerId] = value
            val expected = activePlayers().filter { it.id != broadcasterId }
            if (expected.all { it.id in guesses }) revealRound() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "force_next" && me.isHost) {
            if (phase == "clue") {
                if (clue.isEmpty()) clue = "(Átugrott nyom)"
                clearTimer()
                beginTune()
            } else if (phase == "tune") {
                revealRound()
            }
            return ActionResult(true)
        }

        if (action == "next_round" && phase == "reveal") {
            if (!me.isHost && playerId != broadcasterId) {
                return ActionResult(false, "A házigazda vagy a Rádiós indíthatja a következő kört.")
            }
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
        val guessersTotal = activePlayers().count { it.id != broadcasterId }
        return JSONObject().apply {
            put("round", round)
            put("totalRounds", totalRounds)
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("broadcasterId", broadcasterId)
            put("spectrum", JSONArray().put(spectrum.first).put(spectrum.second))
            put("clue", clue)
            put("guessCount", guesses.size)
            put("guessersTotal", guessersTotal)
            put("summary", if (phase == "reveal") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val isB = playerId == broadcasterId
        val showTarget = isB || phase == "reveal" || phase == "game_over"
        return commonView().apply {
            put("isBroadcaster", isB)
            put("target", if (showTarget) target else JSONObject.NULL)
            put("myGuess", guesses[playerId] ?: JSONObject.NULL)
        }
    }

    override fun getHostView(): JSONObject {
        val showTarget = phase == "reveal" || phase == "game_over"
        return commonView().apply {
            put("target", if (showTarget) target else JSONObject.NULL)
        }
    }

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
