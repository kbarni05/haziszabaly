package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.CoverBoard
import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.random.Random

class CoverStoryGame(
    private val content: GameContent,
    options: JSONObject,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "cover-story",
            title = "Fedősztori",
            subtitle = "Blöff és lebuktatás",
            tagline = "Egy 4×4-es tábla, egy titkos mező — és egy beépült játékos, aki csak teszi a fejét.",
            minPlayers = 3,
            maxPlayers = 10,
            recommended = "3–10 fő",
            accent = "vermilion",
            shotsRule = "Ha a Beépült elbukik, iszik egy felest! Ha megússza vagy ellopja a kört, minden Beavatott iszik egy kortyot!",
            rules = listOf(
                "Mindenki látja a 4×4-es táblát, de csak a Beavatottak tudják, melyik a titkos mező.",
                "Sorban mindenki mond egyetlen rövid nyomot. Ne légy túl egyértelmű, de ne is tűnj gyanúsnak!",
                "Vita után szavazzatok, ki a Beépült. Ha lebukik, még egyetlen tippel ellophatja a győzelmet!"
            )
        )
    }

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val totalRounds = (options.optInt("rounds", 3)).coerceIn(1, 6)
    private val usedBoardIds = mutableSetOf<String>()
    private var lastOutsiderId: String? = null

    private var round = 0
    private var phase = "reveal"
    private lateinit var board: CoverBoard
    private var secretIndex = 0
    private var outsiderId = ""
    private val readyIds = mutableSetOf<String>()
    private var turnOrder = listOf<String>()
    private var turnIndex = 0
    private val clues = mutableListOf<Pair<String, String>>()
    private val votes = mutableMapOf<String, String>()
    private var accusedId: String? = null
    private var caughtOutsider = false
    private var lastStandGuess: Int? = null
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
        var pool = content.coverStoryBoards.filter { it.id !in usedBoardIds }
        if (pool.isEmpty()) {
            usedBoardIds.clear()
            pool = content.coverStoryBoards
        }
        board = pool.random()
        usedBoardIds.add(board.id)

        val players = activePlayers()
        val candidates = if (players.size > 1) players.filter { it.id != lastOutsiderId } else players
        val outsider = candidates.random()
        lastOutsiderId = outsider.id

        secretIndex = Random.nextInt(16)
        outsiderId = outsider.id
        readyIds.clear()
        turnOrder = players.map { it.id }.shuffled()
        turnIndex = 0
        clues.clear()
        votes.clear()
        accusedId = null
        caughtOutsider = false
        lastStandGuess = null
        lastSummary = null
        phase = "reveal"

        setTimer(18_000L) { beginClues() }
        helpers.broadcast()
    }

    private fun beginClues() {
        if (phase != "reveal") return
        phase = "clues"
        turnIndex = 0
        scheduleClueTimeout()
        helpers.broadcast()
    }

    private fun scheduleClueTimeout() {
        setTimer(35_000L) {
            val currentId = turnOrder.getOrNull(turnIndex)
            if (currentId != null) clues.add(currentId to "(passzolt)")
            advanceTurn()
        }
    }

    private fun advanceTurn() {
        turnIndex += 1
        val allPlayers = helpers.getPlayers()
        while (turnIndex < turnOrder.size) {
            val pid = turnOrder[turnIndex]
            val p = allPlayers.find { it.id == pid }
            if (p != null && p.connected) break
            turnIndex += 1
        }
        if (turnIndex >= turnOrder.size) {
            beginVote()
        } else {
            scheduleClueTimeout()
            helpers.broadcast()
        }
    }

    private fun beginVote() {
        phase = "vote"
        votes.clear()
        setTimer(75_000L) { finishVote() }
        helpers.broadcast()
    }

    private fun finishVote() {
        if (phase != "vote") return
        clearTimer()

        val tally = mutableMapOf<String, Int>()
        for (targetId in votes.values) {
            tally[targetId] = (tally[targetId] ?: 0) + 1
        }

        var maxVotes = 0
        val leaders = mutableListOf<String>()
        for ((pid, count) in tally) {
            if (count > maxVotes) {
                maxVotes = count
                leaders.clear()
                leaders.add(pid)
            } else if (count == maxVotes) {
                leaders.add(pid)
            }
        }

        if (leaders.size == 1 && leaders[0] == outsiderId && maxVotes > 0) {
            accusedId = outsiderId
            caughtOutsider = true
            phase = "last_stand"
            setTimer(25_000L) { resolveRound(null) }
            helpers.broadcast()
        } else {
            accusedId = if (leaders.size == 1) leaders[0] else null
            caughtOutsider = false
            resolveRound(null)
        }
    }

    private fun resolveRound(guessIndex: Int?) {
        clearTimer()
        lastStandGuess = guessIndex
        val players = helpers.getPlayers()
        val scoreDeltas = mutableMapOf<String, Int>()
        for (p in players) scoreDeltas[p.id] = 0

        val outcome: String
        val headline: String
        val subline: String

        if (!caughtOutsider) {
            outcome = "escaped"
            scoreDeltas[outsiderId] = 3
            headline = "A Beépült megúszta!"
            subline = "Nem sikerült egyértelműen lebuktatni — a blöff bejött."
        } else if (guessIndex == secretIndex) {
            outcome = "stolen"
            scoreDeltas[outsiderId] = 2
            for ((voterId, targetId) in votes) {
                if (targetId == outsiderId) {
                    scoreDeltas[voterId] = (scoreDeltas[voterId] ?: 0) + 1
                }
            }
            headline = "Lebukott — de ellopta a győzelmet!"
            subline = "Az utolsó esélyén pontosan eltalálta a titkos mezőt: „${board.items[secretIndex]}”."
        } else {
            outcome = "caught"
            for (p in players) {
                if (p.id != outsiderId) {
                    val votedRight = votes[p.id] == outsiderId
                    scoreDeltas[p.id] = if (votedRight) 3 else 1
                }
            }
            headline = "A Beépült elbukott!"
            subline = "A titkos mező „${board.items[secretIndex]}” volt — a Beavatottak győztek."
        }

        for ((pid, pts) in scoreDeltas) {
            if (pts > 0) helpers.addScore(pid, pts)
        }

        val votesArr = JSONArray()
        for ((v, t) in votes) {
            votesArr.put(JSONObject().put("voterId", v).put("targetId", t))
        }
        val deltasObj = JSONObject()
        for ((pid, pts) in scoreDeltas) deltasObj.put(pid, pts)

        lastSummary = JSONObject().apply {
            put("outcome", outcome)
            put("headline", headline)
            put("subline", subline)
            put("outsiderId", outsiderId)
            put("secretIndex", secretIndex)
            put("secretWord", board.items[secretIndex])
            put("lastStandGuess", guessIndex ?: JSONObject.NULL)
            put("votes", votesArr)
            put("scoreDeltas", deltasObj)
        }
        phase = "round_result"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val players = helpers.getPlayers()
        val me = players.find { it.id == playerId } ?: return ActionResult(false)

        if (action == "ready" && phase == "reveal") {
            readyIds.add(playerId)
            if (activePlayers().all { it.id in readyIds }) beginClues() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "submit_clue" && phase == "clues") {
            val currentId = turnOrder.getOrNull(turnIndex)
            if (currentId != playerId) return ActionResult(false, "Most nem te jössz!")
            val text = payload.optString("text", "").trim().replace(Regex("\\s+"), " ").take(32)
            if (text.isEmpty()) return ActionResult(false, "Írj be legalább egy szót!")
            if (playerId != outsiderId && text.equals(board.items[secretIndex], ignoreCase = true)) {
                return ActionResult(false, "Ne írd le szó szerint a titkos mezőt!")
            }
            clues.add(playerId to text)
            clearTimer()
            advanceTurn()
            return ActionResult(true)
        }

        if (action == "vote" && phase == "vote") {
            val targetId = payload.optString("targetId", "")
            if (targetId == playerId) return ActionResult(false, "Saját magadra nem szavazhatsz.")
            if (players.none { it.id == targetId }) return ActionResult(false, "Érvénytelen játékos.")
            votes[playerId] = targetId
            if (activePlayers().all { it.id in votes }) finishVote() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "last_stand_guess" && phase == "last_stand") {
            if (playerId != outsiderId) return ActionResult(false, "Most csak a Beépült tippelhet.")
            val idx = payload.optInt("index", -1)
            if (idx !in 0..15) return ActionResult(false, "Érvénytelen mező.")
            resolveRound(idx)
            return ActionResult(true)
        }

        if (action == "force_next" && me.isHost) {
            when (phase) {
                "reveal" -> beginClues()
                "clues" -> {
                    turnOrder.getOrNull(turnIndex)?.let { clues.add(it to "(átugorva)") }
                    clearTimer()
                    advanceTurn()
                }
                "vote" -> finishVote()
                "last_stand" -> resolveRound(null)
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
        val boardObj = JSONObject().apply {
            put("id", board.id)
            put("title", board.title)
            put("items", JSONArray(board.items))
        }
        val cluesArr = JSONArray()
        for ((pid, text) in clues) {
            cluesArr.put(JSONObject().put("playerId", pid).put("text", text))
        }
        return JSONObject().apply {
            put("round", round)
            put("totalRounds", totalRounds)
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("board", boardObj)
            put("turnOrder", JSONArray(turnOrder))
            put("currentTurnPlayerId", if (phase == "clues") turnOrder.getOrNull(turnIndex) ?: JSONObject.NULL else JSONObject.NULL)
            put("clues", cluesArr)
            put("readyCount", readyIds.size)
            put("voteCount", votes.size)
            put("accusedId", accusedId ?: JSONObject.NULL)
            put("outsiderRevealedId", if (phase == "last_stand" || phase == "round_result") outsiderId else JSONObject.NULL)
            put("summary", if (phase == "round_result") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val isOutsider = playerId == outsiderId
        val revealSecret = !isOutsider || phase == "round_result" || phase == "game_over"
        return commonView().apply {
            put("role", if (isOutsider) "outsider" else "insider")
            put("secretIndex", if (revealSecret) secretIndex else JSONObject.NULL)
            put("isReady", playerId in readyIds)
            put("myVote", votes[playerId] ?: JSONObject.NULL)
        }
    }

    override fun getHostView(): JSONObject {
        val revealSecret = phase == "round_result" || phase == "game_over"
        return commonView().apply {
            put("secretIndex", if (revealSecret) secretIndex else JSONObject.NULL)
        }
    }

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
