package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class QuiplashGame(
    content: GameContent,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "quiplash",
            title = "Csattanó",
            subtitle = "Poénpárbaj (Quiplash-stílus)",
            tagline = "Ugyanarra az elborult felvetésre ketten írtok poént — a többiek szavaznak, a béna válaszért pedig ital jár!",
            minPlayers = 3,
            maxPlayers = 10,
            recommended = "3–10 fő",
            accent = "ochre",
            shotsRule = "A párbaj vesztese iszik 1 kortyot — aki 0 szavazattal (kínos csönd!) ég le, egy teljes felest iszik!",
            rules = listOf(
                "Mindenki kap 2 őrült magyar felvetést — mindegyikre egy titkos ellenfél is válaszol párhuzamosan.",
                "Ezután 1v1 párbajokban jelennek meg a válaszok, a többiek pedig megszavazzák a viccesebbet.",
                "Aki nagy fölénnyel (telitalálattal) nyer, bónuszpontot kap — a 0 szavazatos bukott poén felesbe kerül!"
            )
        )
    }

    private data class Matchup(
        val id: String,
        val prompt: String,
        val playerA: String,
        val playerB: String,
        var answerA: String? = null,
        var answerB: String? = null
    )

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val matchups: List<Matchup>
    private var phase = "write"
    private var battleIndex = 0
    private val votes = mutableMapOf<String, String>()
    private var lastSummary: JSONObject? = null

    init {
        val players = helpers.getPlayers().filter { it.connected }.shuffled()
        val deck = content.quiplashPrompts.shuffled()
        matchups = players.mapIndexed { idx, p ->
            val opp = players[(idx + 1) % players.size]
            Matchup("m_$idx", deck[idx % deck.size], p.id, opp.id)
        }
        setTimer(70_000L) { startBattle(0) }
        helpers.broadcast()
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

    private fun playerDoneWriting(pid: String): Boolean {
        return matchups
            .filter { it.playerA == pid || it.playerB == pid }
            .all { if (it.playerA == pid) it.answerA != null else it.answerB != null }
    }

    private fun startBattle(index: Int) {
        clearTimer()
        if (index >= matchups.size) {
            phase = "game_over"
            helpers.broadcast()
            return
        }
        battleIndex = index
        votes.clear()
        lastSummary = null
        phase = "battle_vote"
        setTimer(30_000L) { resolveBattle() }
        helpers.broadcast()
    }

    private fun resolveBattle() {
        if (phase != "battle_vote") return
        clearTimer()
        val m = matchups.getOrNull(battleIndex) ?: return

        val votersA = mutableListOf<String>()
        val votersB = mutableListOf<String>()
        for ((vid, side) in votes) {
            if (side == "A") votersA.add(vid) else if (side == "B") votersB.add(vid)
        }
        val totalV = votersA.size + votersB.size
        var ptsA = votersA.size
        var ptsB = votersB.size
        val winner: String
        var fullShotLoserId: String? = null
        var sipLoserId: String? = null

        when {
            votersA.size > votersB.size -> {
                winner = "A"
                ptsA += 2
                if (votersB.isEmpty() && totalV > 0) {
                    ptsA += 1
                    fullShotLoserId = m.playerB
                } else {
                    sipLoserId = m.playerB
                }
            }
            votersB.size > votersA.size -> {
                winner = "B"
                ptsB += 2
                if (votersA.isEmpty() && totalV > 0) {
                    ptsB += 1
                    fullShotLoserId = m.playerA
                } else {
                    sipLoserId = m.playerA
                }
            }
            else -> {
                winner = "tie"
                ptsA += 1
                ptsB += 1
            }
        }

        if (ptsA > 0) helpers.addScore(m.playerA, ptsA)
        if (ptsB > 0) helpers.addScore(m.playerB, ptsB)

        lastSummary = JSONObject().apply {
            put("prompt", m.prompt)
            put("playerA", m.playerA)
            put("playerB", m.playerB)
            put("answerA", m.answerA ?: "(Kínos csönd…)")
            put("answerB", m.answerB ?: "(Kínos csönd…)")
            put("votersA", JSONArray(votersA))
            put("votersB", JSONArray(votersB))
            put("ptsA", ptsA)
            put("ptsB", ptsB)
            put("quipWinner", winner)
            put("fullShotLoserId", fullShotLoserId ?: JSONObject.NULL)
            put("sipLoserId", sipLoserId ?: JSONObject.NULL)
        }
        phase = "battle_result"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val me = helpers.getPlayers().find { it.id == playerId } ?: return ActionResult(false)

        if (action == "submit_quip" && phase == "write") {
            val mid = payload.optString("matchupId", "")
            val m = matchups.find { it.id == mid } ?: return ActionResult(false, "Érvénytelen felvetés.")
            val text = payload.optString("text", "").trim().replace(Regex("\\s+"), " ").take(90)
            if (text.isEmpty()) return ActionResult(false, "Írj be egy poént!")
            when (playerId) {
                m.playerA -> m.answerA = text
                m.playerB -> m.answerB = text
                else -> return ActionResult(false)
            }
            if (activePlayers().all { playerDoneWriting(it.id) }) startBattle(0) else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "vote_quip" && phase == "battle_vote") {
            val m = matchups.getOrNull(battleIndex) ?: return ActionResult(false)
            if (playerId == m.playerA || playerId == m.playerB) {
                return ActionResult(false, "A saját párbajodra nem szavazhatsz!")
            }
            val side = payload.optString("side", "")
            if (side != "A" && side != "B") return ActionResult(false)
            votes[playerId] = side
            val expected = activePlayers().filter { it.id != m.playerA && it.id != m.playerB }
            if (expected.all { it.id in votes }) resolveBattle() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "force_next" && me.isHost) {
            if (phase == "write") startBattle(0) else if (phase == "battle_vote") resolveBattle()
            return ActionResult(true)
        }

        if (action == "next_battle" && phase == "battle_result" && me.isHost) {
            startBattle(battleIndex + 1)
            return ActionResult(true)
        }

        return ActionResult(false)
    }

    private fun commonView(): JSONObject {
        val m = matchups.getOrNull(battleIndex)
        val expectedVoters = if (m != null) activePlayers().count { it.id != m.playerA && it.id != m.playerB } else 0
        val curBattle = if (phase == "battle_vote" && m != null) {
            JSONObject().apply {
                put("prompt", m.prompt)
                put("answerA", m.answerA ?: "(Kínos csönd…)")
                put("answerB", m.answerB ?: "(Kínos csönd…)")
            }
        } else JSONObject.NULL

        return JSONObject().apply {
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("battleIndex", battleIndex)
            put("totalBattles", matchups.size)
            put("doneWritersCount", activePlayers().count { playerDoneWriting(it.id) })
            put("expectedWriters", activePlayers().size)
            put("currentBattle", curBattle)
            put("voteCount", votes.size)
            put("expectedVoters", expectedVoters)
            put("summary", if (phase == "battle_result") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val myPrompts = JSONArray()
        matchups.filter { it.playerA == playerId || it.playerB == playerId }.forEach { m ->
            val ans = if (m.playerA == playerId) m.answerA else m.answerB
            myPrompts.put(JSONObject().apply {
                put("id", m.id)
                put("prompt", m.prompt)
                put("myAnswer", ans ?: JSONObject.NULL)
            })
        }
        val m = matchups.getOrNull(battleIndex)
        return commonView().apply {
            put("myPrompts", myPrompts)
            put("isDuelist", m != null && (m.playerA == playerId || m.playerB == playerId))
            put("myVote", votes[playerId] ?: JSONObject.NULL)
        }
    }

    override fun getHostView() = commonView()

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
