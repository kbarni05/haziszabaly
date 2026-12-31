package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.DrinktionaryEntry
import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class DrinktionaryGame(
    content: GameContent,
    options: JSONObject,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "drinktionary",
            title = "Kamuszótár",
            subtitle = "Drinktionary / Balderdash",
            tagline = "Egy létező, elképesztő magyar szó — írj hozzá meggyőző kamu jelentést, és verd át a többieket!",
            minPlayers = 3,
            maxPlayers = 10,
            recommended = "3–10 fő",
            accent = "forest",
            shotsRule = "Rossz tipp = 1 feles! Ha valaki bedől a te kamu jelentésednek, kioszthatsz neki egy felest!",
            rules = listOf(
                "Minden körben felbukkan egy valódi, ritka magyar szó vagy tájszó.",
                "Mindenki ír hozzá egy szótárszerű kamu jelentést — az igazi definíció is titokban bekerül közéjük.",
                "Szavazzatok, melyik az igazi! Aki mellétippel, iszik; akit átvertél, annak kioszthatsz egy felest!"
            )
        )
    }

    private data class DefOption(val id: String, val text: String, val isReal: Boolean, val authorId: String?)

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val totalRounds = options.optInt("rounds", 5).coerceIn(2, 8)
    private val deck = content.drinktionaryWords.shuffled()
    private var ptr = 0

    private var round = 0
    private var phase = "write"
    private lateinit var entry: DrinktionaryEntry
    private val fakes = mutableMapOf<String, String>()
    private var defOptions = listOf<DefOption>()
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
        entry = deck[ptr++ % deck.size]
        fakes.clear()
        defOptions = emptyList()
        votes.clear()
        lastSummary = null
        phase = "write"
        setTimer(55_000L) { beginVote() }
        helpers.broadcast()
    }

    private fun beginVote() {
        if (phase != "write") return
        clearTimer()
        val list = mutableListOf(DefOption("def_real", entry.def, true, null))
        var i = 0
        for ((aid, text) in fakes) list.add(DefOption("def_f_${i++}", text, false, aid))
        if (list.size == 1) {
            list.add(DefOption("def_decoy", "Régi falusi konyhai eszköz, főleg ünnepnapokon használták.", false, null))
        }
        defOptions = list.shuffled()
        votes.clear()
        phase = "vote"
        setTimer(40_000L) { revealRound() }
        helpers.broadcast()
    }

    private fun revealRound() {
        if (phase != "vote") return
        clearTimer()
        val players = helpers.getPlayers()
        val scoreDeltas = mutableMapOf<String, Int>()
        for (p in players) scoreDeltas[p.id] = 0

        val optMap = defOptions.associateBy { it.id }
        val votersByOpt = mutableMapOf<String, MutableList<String>>()
        for (o in defOptions) votersByOpt[o.id] = mutableListOf()

        val wrongVoters = mutableListOf<String>()
        val shotsHanded = mutableMapOf<String, Int>()

        for ((vid, oid) in votes) {
            val opt = optMap[oid] ?: continue
            votersByOpt[oid]?.add(vid)
            if (opt.isReal) {
                scoreDeltas[vid] = (scoreDeltas[vid] ?: 0) + 2
            } else {
                wrongVoters.add(vid)
                if (opt.authorId != null) {
                    scoreDeltas[opt.authorId] = (scoreDeltas[opt.authorId] ?: 0) + 2
                    shotsHanded[opt.authorId] = (shotsHanded[opt.authorId] ?: 0) + 1
                }
            }
        }

        for ((pid, pts) in scoreDeltas) if (pts > 0) helpers.addScore(pid, pts)

        val optsArr = JSONArray()
        for (o in defOptions) {
            optsArr.put(JSONObject().apply {
                put("id", o.id)
                put("text", o.text)
                put("isReal", o.isReal)
                put("authorId", o.authorId ?: JSONObject.NULL)
                put("voters", JSONArray(votersByOpt[o.id] ?: emptyList<String>()))
            })
        }
        val shotsObj = JSONObject()
        for ((k, v) in shotsHanded) shotsObj.put(k, v)
        val deltasObj = JSONObject()
        for ((k, v) in scoreDeltas) deltasObj.put(k, v)

        lastSummary = JSONObject().apply {
            put("word", entry.word)
            put("realDef", entry.def)
            put("wrongVoters", JSONArray(wrongVoters))
            put("shotsHandedOut", shotsObj)
            put("options", optsArr)
            put("scoreDeltas", deltasObj)
        }
        phase = "reveal"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val players = helpers.getPlayers()
        val me = players.find { it.id == playerId } ?: return ActionResult(false)

        if (action == "submit_fake" && phase == "write") {
            val text = payload.optString("text", "").trim().replace(Regex("\\s+"), " ").take(120)
            if (text.length < 4) return ActionResult(false, "Írj egy rövid definíciót!")
            fakes[playerId] = text
            if (activePlayers().all { it.id in fakes }) beginVote() else helpers.broadcast()
            return ActionResult(true)
        }
        if (action == "vote_def" && phase == "vote") {
            val oid = payload.optString("optionId", "")
            val opt = defOptions.find { it.id == oid } ?: return ActionResult(false, "Érvénytelen választás.")
            if (!opt.isReal && opt.authorId == playerId) {
                return ActionResult(false, "A saját kamu jelentésedre nem szavazhatsz!")
            }
            votes[playerId] = opt.id
            if (activePlayers().all { it.id in votes }) revealRound() else helpers.broadcast()
            return ActionResult(true)
        }
        if (action == "force_next" && me.isHost) {
            if (phase == "write") beginVote() else if (phase == "vote") revealRound()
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

    private fun commonView(): JSONObject {
        val pubOpts = if (phase == "vote") {
            JSONArray().apply { defOptions.forEach { put(JSONObject().put("id", it.id).put("text", it.text)) } }
        } else JSONObject.NULL

        return JSONObject().apply {
            put("round", round)
            put("totalRounds", totalRounds)
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("word", entry.word)
            put("fakeCount", fakes.size)
            put("voteCount", votes.size)
            put("expectedCount", activePlayers().size)
            put("publicOptions", pubOpts)
            put("summary", if (phase == "reveal") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val myOwn = if (phase == "vote") defOptions.find { !it.isReal && it.authorId == playerId }?.id else null
        return commonView().apply {
            put("myFake", fakes[playerId] ?: JSONObject.NULL)
            put("myVote", votes[playerId] ?: JSONObject.NULL)
            put("myOwnOptionId", myOwn ?: JSONObject.NULL)
        }
    }

    override fun getHostView() = commonView()

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
