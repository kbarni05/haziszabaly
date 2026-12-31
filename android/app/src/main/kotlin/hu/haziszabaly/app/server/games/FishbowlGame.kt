package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.math.max

class FishbowlGame(
    private val content: GameContent,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "fishbowl",
            title = "Kalapjáték",
            subtitle = "3 fordulós csapatkáosz (Celebrity / Fishbowl)",
            tagline = "Mindenki bedob 3 cetlit a kalapba — ugyanazzal a paklival megy a szabad körülírás, az 1 szavas kör és a néma mutogatás!",
            minPlayers = 2,
            maxPlayers = 10,
            recommended = "4–10 fő",
            accent = "cobalt",
            shotsRule = "A 3 forduló végén a kevesebb pontot szerző csapat minden tagja iszik egy felest!",
            rules = listOf(
                "Mindenki bedob 3 nevet, poént vagy kifejezést a közös kalapba. Két csapat (Cinóber vs. Kobalt) méri össze magát.",
                "45 mp-es körök: 1. forduló szabad körülírás · 2. forduló CSAK EGY SZÓ · 3. forduló néma mutogatás!",
                "Minden fordulóban ugyanazok a cetlik kerülnek vissza a kalapba — a vesztes csapat a végén iszik!"
            )
        )
    }

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val redTeam = mutableListOf<String>()
    private val blueTeam = mutableListOf<String>()
    private var redScore = 0
    private var blueScore = 0

    private val slipsByPlayer = mutableMapOf<String, List<String>>()
    private var allSlips = listOf<String>()
    private val bowl = mutableListOf<String>()
    private var roundNum = 1
    private var activeTeam = "red"
    private var redPtr = 0
    private var bluePtr = 0
    private var activePlayerId: String? = null
    private var currentSlip: String? = null
    private var turnGotCount = 0
    private var phase = "slips"

    init {
        val shuffled = helpers.getPlayers().filter { it.connected }.shuffled()
        shuffled.forEachIndexed { idx, p ->
            if (idx % 2 == 0) redTeam.add(p.id) else blueTeam.add(p.id)
        }
    }

    private fun clearTimer() {
        timerTask?.cancel(false)
        timerTask = null
        phaseDeadline = null
    }

    private fun activePlayers() = helpers.getPlayers().filter { it.connected }

    private fun pickNextPlayer(team: String): String? {
        val list = if (team == "red") redTeam else blueTeam
        if (list.isEmpty()) return null
        val ptr = if (team == "red") (redPtr++ % list.size) else (bluePtr++ % list.size)
        return list[ptr]
    }

    private fun prepareBowlForRound(rNum: Int) {
        roundNum = rNum
        bowl.clear()
        bowl.addAll(allSlips.shuffled())
        currentSlip = null
        turnGotCount = 0
        activePlayerId = pickNextPlayer(activeTeam)
        phase = "ready_turn"
        helpers.broadcast()
    }

    private fun startSlipsComplete() {
        clearTimer()
        val collected = mutableListOf<String>()
        for (arr in slipsByPlayer.values) collected.addAll(arr)
        val fallbacks = content.fishbowlFallbackSlips.shuffled()
        var fi = 0
        val targetMin = max(9, (redTeam.size + blueTeam.size) * 3)
        while (collected.size < targetMin) {
            collected.add(fallbacks[fi++ % fallbacks.size])
        }
        allSlips = collected
        activeTeam = "red"
        prepareBowlForRound(1)
    }

    private fun drawSlip() {
        if (bowl.isEmpty()) {
            clearTimer()
            currentSlip = null
            if (roundNum >= 3) {
                when {
                    redScore > blueScore -> redTeam.forEach { helpers.addScore(it, 4) }
                    blueScore > redScore -> blueTeam.forEach { helpers.addScore(it, 4) }
                    else -> (redTeam + blueTeam).forEach { helpers.addScore(it, 2) }
                }
                phase = "game_over"
                helpers.broadcast()
            } else {
                phase = "round_pause"
                helpers.broadcast()
            }
            return
        }
        currentSlip = bowl.removeAt(bowl.lastIndex)
    }

    private fun endActiveTurn() {
        clearTimer()
        currentSlip?.let {
            bowl.add(0, it)
            bowl.shuffle()
            currentSlip = null
        }
        activeTeam = if (activeTeam == "red") "blue" else "red"
        if ((activeTeam == "red" && redTeam.isEmpty()) || (activeTeam == "blue" && blueTeam.isEmpty())) {
            activeTeam = if (activeTeam == "red") "blue" else "red"
        }
        activePlayerId = pickNextPlayer(activeTeam)
        phase = "ready_turn"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val me = helpers.getPlayers().find { it.id == playerId } ?: return ActionResult(false)

        if (action == "submit_slips" && phase == "slips") {
            val arr = payload.optJSONArray("slips") ?: return ActionResult(false, "Írj be 3 cetlit!")
            val cleaned = (0 until arr.length())
                .map { arr.optString(it, "").trim().replace(Regex("\\s+"), " ").take(40) }
                .filter { it.length >= 2 }
            if (cleaned.size < 3) return ActionResult(false, "Írj be pontosan 3 cetlit a kalapba!")
            slipsByPlayer[playerId] = cleaned.take(3)
            if (activePlayers().all { it.id in slipsByPlayer }) startSlipsComplete() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "start_turn" && phase == "ready_turn") {
            if (playerId != activePlayerId && !me.isHost) {
                return ActionResult(false, "A soron következő játékos vagy a házigazda indíthatja a 45 másodpercet!")
            }
            turnGotCount = 0
            phase = "active_turn"
            drawSlip()
            if (phase == "active_turn") {
                phaseDeadline = System.currentTimeMillis() + 45_000L
                timerTask = scheduler.schedule({
                    helpers.withLock {
                        timerTask = null
                        phaseDeadline = null
                        endActiveTurn()
                    }
                }, 45_000L, TimeUnit.MILLISECONDS)
                helpers.broadcast()
            }
            return ActionResult(true)
        }

        if (action == "slip_got" && phase == "active_turn") {
            if (playerId != activePlayerId && !me.isHost) return ActionResult(false)
            if (activeTeam == "red") redScore += 1 else blueScore += 1
            turnGotCount += 1
            activePlayerId?.let { helpers.addScore(it, 1) }
            drawSlip()
            if (phase == "active_turn") helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "slip_pass" && phase == "active_turn") {
            if (playerId != activePlayerId && !me.isHost) return ActionResult(false)
            currentSlip?.let {
                bowl.add(0, it)
                currentSlip = null
            }
            drawSlip()
            if (phase == "active_turn") helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "next_fishbowl_round" && phase == "round_pause" && me.isHost) {
            activeTeam = if (activeTeam == "red") "blue" else "red"
            prepareBowlForRound(roundNum + 1)
            return ActionResult(true)
        }

        if (action == "force_next" && me.isHost) {
            if (phase == "slips") startSlipsComplete()
            else if (phase == "active_turn") endActiveTurn()
            return ActionResult(true)
        }

        return ActionResult(false)
    }

    private fun roundMeta(): Pair<String, String> = when (roundNum) {
        1 -> "1. forduló: Szabad körülírás" to "Bármit mondhatsz, csak a cetlin lévő szót nem!"
        2 -> "2. forduló: Csak EGY szó!" to "Minden cetlihez egyetlen szót mondhatsz!"
        else -> "3. forduló: Néma mutogatás!" to "Egy hang nélkül, csak pantomimmal mutogasd el!"
    }

    private fun commonView(): JSONObject {
        val (rTitle, rDesc) = roundMeta()
        val losing = when {
            redScore < blueScore -> "red"
            blueScore < redScore -> "blue"
            else -> "tie"
        }
        return JSONObject().apply {
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("roundNum", roundNum)
            put("roundTitle", rTitle)
            put("roundDesc", rDesc)
            put("teams", JSONObject().put("red", JSONArray(redTeam)).put("blue", JSONArray(blueTeam)))
            put("teamScores", JSONObject().put("red", redScore).put("blue", blueScore))
            put("slipsSubmittedCount", slipsByPlayer.size)
            put("expectedCount", activePlayers().size)
            put("bowlRemaining", bowl.size + if (currentSlip != null) 1 else 0)
            put("totalSlips", allSlips.size)
            put("activeTeam", activeTeam)
            put("activePlayerId", activePlayerId ?: JSONObject.NULL)
            put("turnGotCount", turnGotCount)
            put("losingTeam", losing)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val isMyTurn = playerId == activePlayerId
        val myTeam = if (playerId in redTeam) "red" else "blue"
        return commonView().apply {
            put("myTeam", myTeam)
            put("isMyTurn", isMyTurn)
            put("hasSubmittedSlips", playerId in slipsByPlayer)
            put("currentSlip", if (isMyTurn && phase == "active_turn") currentSlip ?: JSONObject.NULL else JSONObject.NULL)
            put("sampleSlips", JSONArray(content.fishbowlFallbackSlips.shuffled().take(3)))
        }
    }

    override fun getHostView() = commonView()

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
