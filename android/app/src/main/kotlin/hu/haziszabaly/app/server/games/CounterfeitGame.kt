package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class CounterfeitGame(
    content: GameContent,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "counterfeit",
            title = "Hamisítvány",
            subtitle = "Rajz és cím-szabotázs",
            tagline = "Rajzolj meg egy abszurd jelenetet — a többiek pedig hamis címekkel próbálják átverni a galériát.",
            minPlayers = 3,
            maxPlayers = 10,
            recommended = "3–10 fő",
            accent = "forest",
            shotsRule = "Ha bedőlsz valaki kamucímének, iszol egy kortyot — ha a művész rajzát senki sem ismeri fel, a művész iszik egy felest!",
            rules = listOf(
                "Mindenki egyszerre kap egy titkos rajzfeladatot, és 60 másodperc alatt megrajzolja az ujjával.",
                "Ezután kiállítjuk a műveket: a művész kivételével mindenki ír hozzá egy meggyőző kamucímet.",
                "Szavazzatok, melyik volt az eredeti feladat! Pont jár a felismerésért és minden átvert szavazóért is."
            )
        )
    }

    private data class Artwork(
        val artistId: String,
        val prompt: String,
        var imageData: String? = null,
        var submitted: Boolean = false
    )

    private data class TitleOption(
        val id: String,
        val text: String,
        val isReal: Boolean,
        val authorId: String?
    )

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val artworks: List<Artwork>
    private var phase = "draw"
    private var showcaseIndex = 0
    private val fakeTitles = mutableMapOf<String, String>()
    private var options = listOf<TitleOption>()
    private val votes = mutableMapOf<String, String>()
    private var lastSummary: JSONObject? = null

    init {
        val players = helpers.getPlayers().filter { it.connected }
        val deck = content.counterfeitPrompts.shuffled()
        artworks = players.mapIndexed { idx, p ->
            Artwork(artistId = p.id, prompt = deck[idx % deck.size])
        }
        startDrawingPhase()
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

    private fun currentArtwork(): Artwork? = artworks.getOrNull(showcaseIndex)

    private fun normalizeTitle(str: String): String {
        return str.trim()
            .lowercase()
            .replace(Regex("[.,!?;:\"'„”\\-–—]"), "")
            .replace(Regex("\\s+"), " ")
    }

    private fun startDrawingPhase() {
        phase = "draw"
        setTimer(65_000L) { startShowcase(0) }
        helpers.broadcast()
    }

    private fun startShowcase(index: Int) {
        clearTimer()
        if (index >= artworks.size) {
            phase = "game_over"
            helpers.broadcast()
            return
        }
        showcaseIndex = index
        fakeTitles.clear()
        options = emptyList()
        votes.clear()
        lastSummary = null
        phase = "fake_title"
        setTimer(40_000L) { beginVoting() }
        helpers.broadcast()
    }

    private fun beginVoting() {
        if (phase != "fake_title") return
        clearTimer()
        val art = currentArtwork() ?: return

        val list = mutableListOf(
            TitleOption("opt_real", art.prompt, true, art.artistId)
        )
        var idx = 0
        for ((authorId, text) in fakeTitles) {
            list.add(TitleOption("opt_f_${idx++}", text, false, authorId))
        }
        if (list.size == 1) {
            list.add(TitleOption("opt_decoy", "Ismeretlen művész: Cím nélküli tanulmány", false, null))
        }

        options = list.shuffled()
        votes.clear()
        phase = "vote"
        setTimer(35_000L) { resolveShowcase() }
        helpers.broadcast()
    }

    private fun resolveShowcase() {
        if (phase != "vote") return
        clearTimer()
        val art = currentArtwork() ?: return

        val playersAll = helpers.getPlayers()
        val scoreDeltas = mutableMapOf<String, Int>()
        for (p in playersAll) scoreDeltas[p.id] = 0

        val optMap = options.associateBy { it.id }
        val votersByOpt = mutableMapOf<String, MutableList<String>>()
        for (o in options) votersByOpt[o.id] = mutableListOf()

        var correctCount = 0
        for ((voterId, optId) in votes) {
            val opt = optMap[optId] ?: continue
            votersByOpt[optId]?.add(voterId)
            if (opt.isReal) {
                scoreDeltas[voterId] = (scoreDeltas[voterId] ?: 0) + 2
                correctCount += 1
            } else if (opt.authorId != null) {
                scoreDeltas[opt.authorId] = (scoreDeltas[opt.authorId] ?: 0) + 2
            }
        }
        if (correctCount > 0) {
            scoreDeltas[art.artistId] = (scoreDeltas[art.artistId] ?: 0) + correctCount
        }
        for ((pid, pts) in scoreDeltas) {
            if (pts > 0) helpers.addScore(pid, pts)
        }

        val optsArr = JSONArray()
        for (o in options) {
            optsArr.put(JSONObject().apply {
                put("id", o.id)
                put("text", o.text)
                put("isReal", o.isReal)
                put("authorId", o.authorId ?: JSONObject.NULL)
                put("voters", JSONArray(votersByOpt[o.id] ?: emptyList<String>()))
            })
        }
        val deltasObj = JSONObject()
        for ((pid, pts) in scoreDeltas) deltasObj.put(pid, pts)

        lastSummary = JSONObject().apply {
            put("artistId", art.artistId)
            put("realPrompt", art.prompt)
            put("options", optsArr)
            put("scoreDeltas", deltasObj)
        }
        phase = "showcase_result"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val playersAll = helpers.getPlayers()
        val me = playersAll.find { it.id == playerId } ?: return ActionResult(false)

        if (action == "submit_drawing" && phase == "draw") {
            val art = artworks.find { it.artistId == playerId } ?: return ActionResult(false)
            val data = payload.optString("imageData", "")
            if (data.isNotEmpty() && !data.startsWith("data:image/")) {
                return ActionResult(false, "Érvénytelen rajzformátum.")
            }
            if (data.length > 500_000) return ActionResult(false, "Túl nagy képfájl.")
            art.imageData = data.ifEmpty { null }
            art.submitted = true

            val aliveIds = activePlayers().map { it.id }.toSet()
            if (artworks.filter { it.artistId in aliveIds }.all { it.submitted }) {
                startShowcase(0)
            } else {
                helpers.broadcast()
            }
            return ActionResult(true)
        }

        if (action == "submit_fake_title" && phase == "fake_title") {
            val art = currentArtwork() ?: return ActionResult(false)
            if (playerId == art.artistId) return ActionResult(false, "A saját művedhez nem írhatsz kamucímet.")
            val text = payload.optString("text", "").trim().replace(Regex("\\s+"), " ").take(72)
            if (text.length < 2) return ActionResult(false, "Írj egy rövid címet a rajzhoz!")
            if (normalizeTitle(text) == normalizeTitle(art.prompt)) {
                return ActionResult(false, "Hoppá! Pont az eredeti címet találtad el — írj helyette egy hamisat!")
            }
            fakeTitles[playerId] = text
            val expected = activePlayers().filter { it.id != art.artistId }
            if (expected.all { it.id in fakeTitles }) beginVoting() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "vote_title" && phase == "vote") {
            val art = currentArtwork() ?: return ActionResult(false)
            if (playerId == art.artistId) return ActionResult(false, "A művész ebben a körben nem szavaz.")
            val optId = payload.optString("optionId", "")
            val opt = options.find { it.id == optId } ?: return ActionResult(false, "Érvénytelen választás.")
            if (!opt.isReal && opt.authorId == playerId) {
                return ActionResult(false, "A saját kamucímedre nem szavazhatsz!")
            }
            votes[playerId] = opt.id
            val expected = activePlayers().filter { it.id != art.artistId }
            if (expected.all { it.id in votes }) resolveShowcase() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "force_next" && me.isHost) {
            when (phase) {
                "draw" -> startShowcase(0)
                "fake_title" -> beginVoting()
                "vote" -> resolveShowcase()
            }
            return ActionResult(true)
        }

        if (action == "next_showcase" && phase == "showcase_result" && me.isHost) {
            startShowcase(showcaseIndex + 1)
            return ActionResult(true)
        }

        return ActionResult(false)
    }

    private fun commonView(): JSONObject {
        val art = currentArtwork()
        val submittedCount = artworks.count { it.submitted }
        val nonArtistCount = if (art != null) activePlayers().count { it.id != art.artistId } else 0

        val pubOpts = if (phase == "vote") {
            JSONArray().apply {
                for (o in options) put(JSONObject().put("id", o.id).put("text", o.text))
            }
        } else {
            JSONObject.NULL
        }

        return JSONObject().apply {
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("totalArtworks", artworks.size)
            put("showcaseIndex", showcaseIndex)
            put("submittedCount", submittedCount)
            put("artworkImage", if (phase != "draw" && phase != "game_over" && art?.imageData != null) art.imageData else JSONObject.NULL)
            put("fakeTitleCount", fakeTitles.size)
            put("voteCount", votes.size)
            put("expectedCount", nonArtistCount)
            put("publicOptions", pubOpts)
            put("summary", if (phase == "showcase_result") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val myArt = artworks.find { it.artistId == playerId }
        val art = currentArtwork()
        val myOwnId = if (phase == "vote") options.find { !it.isReal && it.authorId == playerId }?.id else null
        return commonView().apply {
            put("myPrompt", myArt?.prompt ?: JSONObject.NULL)
            put("hasSubmittedDrawing", myArt?.submitted ?: false)
            put("isCurrentArtist", art?.artistId == playerId)
            put("myFakeTitle", fakeTitles[playerId] ?: JSONObject.NULL)
            put("myVote", votes[playerId] ?: JSONObject.NULL)
            put("myOwnOptionId", myOwnId ?: JSONObject.NULL)
        }
    }

    override fun getHostView(): JSONObject = commonView()

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
