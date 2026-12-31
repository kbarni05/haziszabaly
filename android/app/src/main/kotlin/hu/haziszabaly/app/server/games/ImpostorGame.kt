package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.random.Random

class ImpostorGame(
    content: GameContent,
    options: JSONObject,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "impostor",
            title = "Imposztor",
            subtitle = "Undercover — egy majdnem ugyanolyan szó",
            tagline = "Egyetlen ember kicsit más szót kap a telefonjára — és még ő sem tudja biztosan, hogy ő-e az imposztor!",
            minPlayers = 3,
            maxPlayers = 10,
            recommended = "3–10 fő",
            accent = "ochre",
            shotsRule = "Ha lekapcsoljátok az Imposztort, ő iszik egy felest! Ha ártatlant szavaztok ki, mindenki más iszik!",
            rules = listOf(
                "Mindenki kap egy titkos szót a telefonjára. Egyetlen Imposztor egy nagyon közeli, de másik szót kap!",
                "Senkinek nem áruljuk el, ki az Imposztor — körben 1-szavas nyomokból kell rájönni!",
                "Szavazzatok ki valakit: ha eltaláljátok az Imposztort, ő iszik; ha ártatlant, mindenki más iszik!"
            )
        )
    }

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val totalRounds = options.optInt("rounds", 3).coerceIn(1, 6)
    private val deck = content.impostorPairs.shuffled()
    private var ptr = 0
    private var lastImpostorId: String? = null

    private var round = 0
    private var phase = "clues"
    private var civilWord = ""
    private var impostorWord = ""
    private var impostorId = ""
    private var turnOrder = listOf<String>()
    private var turnIndex = 0
    private val clues = mutableListOf<Pair<String, String>>()
    private val votes = mutableMapOf<String, String>()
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

    private fun startRound() {
        round += 1
        val pair = deck[ptr++ % deck.size]
        val flip = Random.nextBoolean()
        civilWord = if (flip) pair.first else pair.second
        impostorWord = if (flip) pair.second else pair.first

        val alive = activePlayers()
        val cands = if (alive.size > 1) alive.filter { it.id != lastImpostorId } else alive
        val imp = cands.random()
        lastImpostorId = imp.id

        impostorId = imp.id
        turnOrder = alive.map { it.id }.shuffled()
        turnIndex = 0
        clues.clear()
        votes.clear()
        lastSummary = null
        phase = "clues"

        scheduleClueTimeout()
        helpers.broadcast()
    }

    private fun scheduleClueTimeout() {
        setTimer(35_000L) {
            turnOrder.getOrNull(turnIndex)?.let { clues.add(it to "(passz)") }
            advanceTurn()
        }
    }

    private fun advanceTurn() {
        turnIndex += 1
        val all = helpers.getPlayers()
        while (turnIndex < turnOrder.size) {
            val p = all.find { it.id == turnOrder[turnIndex] }
            if (p != null && p.connected) break
            turnIndex += 1
        }
        if (turnIndex >= turnOrder.size) beginVote()
        else {
            scheduleClueTimeout()
            helpers.broadcast()
        }
    }

    private fun beginVote() {
        phase = "vote"
        votes.clear()
        setTimer(65_000L) { resolveRound() }
        helpers.broadcast()
    }

    private fun resolveRound() {
        if (phase != "vote") return
        clearTimer()
        val players = helpers.getPlayers()
        val tally = mutableMapOf<String, Int>()
        for (tid in votes.values) tally[tid] = (tally[tid] ?: 0) + 1

        var maxV = 0
        val leaders = mutableListOf<String>()
        for ((pid, c) in tally) {
            if (c > maxV) {
                maxV = c
                leaders.clear()
                leaders.add(pid)
            } else if (c == maxV) leaders.add(pid)
        }

        val eliminatedId = if (leaders.size == 1 && maxV > 0) leaders[0] else null
        val sniped = eliminatedId == impostorId

        val scoreDeltas = mutableMapOf<String, Int>()
        for (p in players) scoreDeltas[p.id] = 0

        val drinkers = if (sniped) {
            for (p in players) {
                if (p.id != impostorId) scoreDeltas[p.id] = if (votes[p.id] == impostorId) 3 else 1
            }
            listOf(impostorId)
        } else {
            scoreDeltas[impostorId] = 3
            players.filter { it.id != impostorId }.map { it.id }
        }

        for ((pid, pts) in scoreDeltas) if (pts > 0) helpers.addScore(pid, pts)

        val deltasObj = JSONObject()
        for ((pid, pts) in scoreDeltas) deltasObj.put(pid, pts)

        lastSummary = JSONObject().apply {
            put("sniped", sniped)
            put("eliminatedId", eliminatedId ?: JSONObject.NULL)
            put("impostorId", impostorId)
            put("civilWord", civilWord)
            put("impostorWord", impostorWord)
            put("drinkers", JSONArray(drinkers))
            put("scoreDeltas", deltasObj)
        }
        phase = "round_result"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val players = helpers.getPlayers()
        val me = players.find { it.id == playerId } ?: return ActionResult(false)

        if (action == "submit_clue" && phase == "clues") {
            if (turnOrder.getOrNull(turnIndex) != playerId) return ActionResult(false, "Most nem te jössz!")
            val text = payload.optString("text", "").trim().replace(Regex("\\s+"), " ").take(30)
            if (text.isEmpty()) return ActionResult(false, "Írj be egy szót!")
            val myWord = if (playerId == impostorId) impostorWord else civilWord
            if (text.equals(myWord, ignoreCase = true)) {
                return ActionResult(false, "A saját szavadat ne írd le szó szerint!")
            }
            clues.add(playerId to text)
            clearTimer()
            advanceTurn()
            return ActionResult(true)
        }
        if (action == "vote" && phase == "vote") {
            val tid = payload.optString("targetId", "")
            if (tid == playerId) return ActionResult(false, "Saját magadra nem szavazhatsz.")
            if (players.none { it.id == tid }) return ActionResult(false, "Érvénytelen játékos.")
            votes[playerId] = tid
            if (activePlayers().all { it.id in votes }) resolveRound() else helpers.broadcast()
            return ActionResult(true)
        }
        if (action == "force_next" && me.isHost) {
            if (phase == "clues") {
                turnOrder.getOrNull(turnIndex)?.let { clues.add(it to "(átugorva)") }
                clearTimer()
                advanceTurn()
            } else if (phase == "vote") resolveRound()
            return ActionResult(true)
        }
        if (action == "next_round" && me.isHost && phase == "round_result") {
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
        val cluesArr = JSONArray()
        for ((pid, t) in clues) cluesArr.put(JSONObject().put("playerId", pid).put("text", t))
        return JSONObject().apply {
            put("round", round)
            put("totalRounds", totalRounds)
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("currentTurnPlayerId", if (phase == "clues") turnOrder.getOrNull(turnIndex) ?: JSONObject.NULL else JSONObject.NULL)
            put("clues", cluesArr)
            put("voteCount", votes.size)
            put("expectedCount", activePlayers().size)
            put("summary", if (phase == "round_result") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
        }
    }

    override fun getPlayerView(playerId: String) = commonView().apply {
        put("myWord", if (playerId == impostorId) impostorWord else civilWord)
        put("myVote", votes[playerId] ?: JSONObject.NULL)
    }

    override fun getHostView() = commonView()

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
