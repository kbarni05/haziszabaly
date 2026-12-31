package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class MostLikelyGame(
    content: GameContent,
    options: JSONObject,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "most-likely",
            title = "Ki a legvalószínűbb?",
            subtitle = "Vak szavazás és felesek",
            tagline = "Mindenki titokban felír egy nevet a kérdésre — egyszerre fordulnak fel a lapok!",
            minPlayers = 3,
            maxPlayers = 10,
            recommended = "3–10 fő",
            accent = "cobalt",
            shotsRule = "A legtöbb szavazatot kapó játékos iszik egy felest — döntetlennél MINDENKI iszik, aki a holtversenyben lévőkre szavazott!",
            rules = listOf(
                "Minden körben megjelenik egy csípős „Ki a legvalószínűbb…” kérdés.",
                "Mindenki titokban rábök egy játékosra az asztalnál.",
                "Egyszerre fordulnak fel a szavazatok! A „győztes” iszik egy felest, döntetlen esetén a rájuk szavazók mind isznak!"
            )
        )
    }

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val totalRounds = options.optInt("rounds", 7).coerceIn(3, 12)
    private val deck = content.mostLikelyPrompts.shuffled()
    private var ptr = 0

    private var round = 0
    private var phase = "vote"
    private var prompt = ""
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
        prompt = deck[ptr++ % deck.size]
        votes.clear()
        lastSummary = null
        phase = "vote"
        setTimer(35_000L) { revealRound() }
        helpers.broadcast()
    }

    private fun revealRound() {
        if (phase != "vote") return
        clearTimer()
        val players = helpers.getPlayers()
        val tally = LinkedHashMap<String, MutableList<String>>()
        for (p in players) tally[p.id] = mutableListOf()
        for ((vid, tid) in votes) tally[tid]?.add(vid)

        var maxVotes = 0
        val leaders = mutableListOf<String>()
        for ((pid, voters) in tally) {
            if (voters.size > maxVotes) {
                maxVotes = voters.size
                leaders.clear()
                leaders.add(pid)
            } else if (voters.size == maxVotes && maxVotes > 0) {
                leaders.add(pid)
            }
        }

        val isTie = leaders.size > 1
        val drinkers = mutableListOf<String>()
        val scoreDeltas = mutableMapOf<String, Int>()
        for (p in players) scoreDeltas[p.id] = 0

        if (maxVotes > 0) {
            if (!isTie) {
                drinkers.add(leaders[0])
            } else {
                val set = LinkedHashSet<String>()
                for (lid in leaders) tally[lid]?.forEach { set.add(it) }
                drinkers.addAll(set)
            }
            for ((vid, tid) in votes) {
                if (tid in leaders) {
                    scoreDeltas[vid] = 1
                    helpers.addScore(vid, 1)
                }
            }
        }

        val breakdown = JSONArray()
        players.map { p -> p.id to (tally[p.id] ?: emptyList()) }
            .filter { it.second.isNotEmpty() }
            .sortedByDescending { it.second.size }
            .forEach { (pid, voters) ->
                breakdown.put(JSONObject().apply {
                    put("playerId", pid)
                    put("voters", JSONArray(voters))
                    put("count", voters.size)
                })
            }

        val deltasObj = JSONObject()
        for ((pid, pts) in scoreDeltas) deltasObj.put(pid, pts)

        lastSummary = JSONObject().apply {
            put("isTie", isTie)
            put("leaders", JSONArray(leaders))
            put("drinkers", JSONArray(drinkers))
            put("maxVotes", maxVotes)
            put("breakdown", breakdown)
            put("scoreDeltas", deltasObj)
        }
        phase = "reveal"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val players = helpers.getPlayers()
        val me = players.find { it.id == playerId } ?: return ActionResult(false)

        if (action == "vote" && phase == "vote") {
            val tid = payload.optString("targetId", "")
            if (players.none { it.id == tid }) return ActionResult(false, "Érvénytelen játékos.")
            votes[playerId] = tid
            if (activePlayers().all { it.id in votes }) revealRound() else helpers.broadcast()
            return ActionResult(true)
        }
        if (action == "force_next" && me.isHost && phase == "vote") {
            revealRound()
            return ActionResult(true)
        }
        if (action == "next_round" && me.isHost && phase == "reveal") {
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

    private fun commonView() = JSONObject().apply {
        put("round", round)
        put("totalRounds", totalRounds)
        put("phase", phase)
        put("deadline", phaseDeadline ?: JSONObject.NULL)
        put("prompt", prompt)
        put("voteCount", votes.size)
        put("expectedCount", activePlayers().size)
        put("summary", if (phase == "reveal") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
    }

    override fun getPlayerView(playerId: String) = commonView().apply {
        put("myVote", votes[playerId] ?: JSONObject.NULL)
    }

    override fun getHostView() = commonView()

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
